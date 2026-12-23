module AiWriter
  # Copilot's chat endpoint. Streams an SSE response from the provider so the widget can show
  # thinking as it happens, then the client parses the model's { reply, actions } JSON and
  # executes any edit operations against the block editor. The API key never leaves the server.
  class CompletionsController < Admin::BaseController
    include ActionController::Live

    # Conversation history survives reloads and worker changes; the browser owns the design.
    CLIENT_SESSIONS = ClientSessions.new
    # The round ceiling is a safety net, not the finish line. Capping tightly is what leaves a user
    # with half a page: the model is not out of ideas, it is out of the allowance. So the allowance
    # is generous, the client loop keeps feeding it, and the completion judge below decides whether
    # the request is actually satisfied instead of counting rounds and stopping.
    # A whole landing page from a mid-size model takes 30–50 rounds (reads, one section per call,
    # retries); past this the run pauses and the editor offers to continue.
    MAX_CLIENT_ROUNDS = 64
    # How many times one request may be sent back to the model because the judge found it unfinished.
    # Each interruption costs a model call, so this stays small; the judge is a correction, not a loop.
    MAX_CLIENT_JUDGMENTS = 3
    # The same failing call, byte for byte, cannot succeed on a second try — the payload is the same
    # payload. One retry is a fix attempt; the identical repeat after it is a loop, so it ends there.
    MAX_REPEAT_ATTEMPTS = 2
    # Rounds in a row in which every tool call failed. Different broken calls each round is still the
    # same dead end: nothing is being learned and nothing is landing, so the request is stopped and
    # reported rather than paid for until the round ceiling is reached.
    MAX_BARREN_ROUNDS = 3
    # Joins a call's tool name to its raw arguments into one comparison key. A unit separator cannot
    # occur in either part, so two different calls can never collide into one signature.
    SIGNATURE_SEPARATOR = "\u001F"

    def self.prune_sessions
      CLIENT_SESSIONS.cleanup
    end

    # Instructs the model to chat conversationally and, only when the user asks to change the
    # document, return edit operations. Keep this in lockstep with the client-side executor
    # in app/views/ai_writer/_editor_toolbar.html.erb.
    COPILOT_SYSTEM_PROMPT = <<~PROMPT
      You are Copilot, a conversational editing assistant inside a CMS block editor. Chat with
      the user naturally. When the user asks you to write, rewrite, or change the document,
      ALSO return edit operations.

      The document is a JSON array of blocks. Supported block types and their data:
      - heading: { level: 1-4, text }
      - paragraph: { text }
      - image: { url, alt, caption }
      - quote: { text, attribution }
      - list: { ordered: bool, items: "line one\\nline two" }
      - code: { language, code }
      - separator: {}
      - callout: { tone: "info|success|warning|danger", text }
      - button: { style: "primary|secondary", label, url }
      - rich_text: { json: a TipTap doc like {"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Hi","marks":[{"type":"bold"}]}]}]} }

      The user's mode tells you what they want:
      - draft: write NEW content for their request and append it.
      - continue: continue the document naturally and append.
      - rewrite_page: replace the ENTIRE document.
      - improve: improve the existing document.

      Respond with ONLY valid JSON (no markdown fences, no commentary, no trailing text):
      {"reply":"your conversational reply (plain text)","actions":[
        {"op":"append_blocks","blocks":[...]},
        {"op":"rewrite_page","blocks":[...]},
        {"op":"replace_range","start":0,"end":3,"blocks":[...]},
        {"op":"update_block","index":2,"data":{...}},
        {"op":"remove_blocks","start":1,"count":2}
      ]}
      "actions" is OPTIONAL — include it only when the user asks to change the document, and
      then "reply" should briefly confirm what you changed. Use existing block data shapes
      exactly. Prefer rich_text blocks for bold, italic, or links. Keep heading levels
      consistent with the document.
    PROMPT

    def create
      client = AiWriter::Client.new(site: Current.site)
      unless client.configured?
        render json: { error: "Copilot is not configured — add an API key in Settings → Copilot." }, status: :unprocessable_entity
        return
      end
      return render json: { error: AiWriter::Usage.limit_message }, status: :too_many_requests unless AiWriter::Usage.consume!(Current.site)

      render json: { markdown: client.generate(build_prompt) }
    rescue AiWriter::Client::Error => e
      render json: { error: e.message }, status: :unprocessable_entity
    end

    # Streaming chat. Writes SSE events to the response; closes the stream in an ensure so a
    # provider error still terminates the connection.
    def chat
      client = AiWriter::Client.new(site: Current.site)
      unless client.configured?
        stream_json(error: "Copilot is not configured — add an API key in Settings → Copilot.")
        return
      end
      unless AiWriter::Usage.consume!(Current.site)
        stream_json(error: AiWriter::Usage.limit_message)
        return
      end

      response.headers["Content-Type"] = "text/event-stream"

      # Client-driven mode: the design lives in the browser (builder.copilotTools). The server
      # relays the model's tool calls to the client, which executes them against the live store
      # and POSTs results back via tool_result to resume the loop.
      if params[:clientTools]
        self.class.prune_sessions
        session_id = SecureRandom.hex(24)
        # The tool list is parsed once: it is both what the provider may call and what the
        # prompt is allowed to promise (see #images_rule).
        client_tools = parse_client_tools
        CLIENT_SESSIONS[session_id] = {
          messages: [ { role: "user", content: client_build_prompt } ],
          system: client_system_prompt(client_tools),
          tools: client_tools,
          # Kept for the completion judge: the judge compares what was asked against what the page
          # actually holds, and neither is recoverable from the tool results alone.
          request: params[:prompt].to_s,
          design_index: params[:designIndex].to_s,
          rounds: 0,
          user_id: current_user.id,
          site_id: Current.site.id,
          created_at: Time.now
        }
        run_client_round(client, session_id, [])
        return
      end

      # A working copy of the current design that the editing tools mutate server-side. When
      # any editing tool runs, the updated spec streams back as a "design" event after the reply.
      # The page's current custom CSS/JS seed the copy so precision edits (css_edit) build on
      # the existing stylesheet instead of replacing it.
      design = AiWriter::Design.new(
        Array(params[:currentSections]),
        custom_css: params[:customCss].to_s,
        custom_js: params[:customJs].to_s
      )
      design_dirty = false
      mcp_configured = mcp_enabled? && mcp_token.present?
      mcp_client = mcp_configured ? AiWriter::McpClient.new(url: mcp_url, token: mcp_token) : nil
      @web_client = AiWriter::WebClient.new(site: Current.site)
      executor = lambda do |name, arguments|
        # Stream the tool turn so the widget can show what the AI is doing, subtly.
        stream_json(tool: { name: name.to_s, args: arguments })
        if EDITING_TOOL_NAMES.include?(name.to_s)
          design_dirty = true
          design.apply_tool(name, arguments)
          # Live editing: stream the updated design right after each edit tool so the canvas
          # morphs in real time as the model works, instead of waiting for the whole reply.
          stream_json(design: design.to_spec)
          "ok — design now has #{design.sections.length} sections"
        elsif READ_TOOL_NAMES.include?(name.to_s)
          design.apply_tool(name, arguments) # read-only: returns data, never mutates
        elsif WEB_TOOL_NAMES.include?(name.to_s)
          web_tool_result(name, arguments)
        elsif mcp_client
          mcp_client.call(name, arguments)
        else
          "unknown tool: #{name}"
        end
      rescue StandardError => e
        "MCP tool error: #{e.message}"
      end

      tools = EDITING_TOOL_SCHEMAS + READ_TOOL_SCHEMAS + web_tool_schemas + mcp_tools

      # Phase 1 — BUILD. The model creates the design (via editing tools and/or the marked-text
      # format). For the page builder we buffer the raw content so it's not shown verbatim; the
      # design is streamed as a "design" event instead.
      build_content = +""
      client.stream_chat(build_messages, system: system_prompt, tools: tools, tool_executor: executor) do |piece|
        if piece.is_a?(Hash)
          stream_json(choice: { delta: piece }) unless piece[:content] && params[:env] == "html"
          build_content << piece[:content].to_s if piece[:content]
        else
          stream_json(choice: { delta: { content: piece } })
          build_content << piece.to_s
        end
      end

      # If the build came back as a marked-text design (no editing tools ran), the server parses
      # it so the design state is authoritative — and streamed as a design event, not raw text.
      if spec = AiWriter::DesignSpec.parse(build_content)
        design = AiWriter::Design.new(spec["elementLists"], custom_css: spec["customCss"], custom_js: spec["customJs"])
        design_dirty = true
        stream_json(design: design.to_spec)
        reply = spec["reply"].presence
        stream_json(choice: { delta: { content: reply } }) if reply
      elsif build_content.present? && params[:env] != "html"
        stream_json(choice: { delta: { content: build_content } })
      end

      # Phase 2 — REVIEW & REFINE (agentic loop). For whole-page work (design/rewrite) we hand the
      # just-built design back to the model with the editing tools and a critique instruction. It
      # reads, criticises, and refines via tools (each edit streams live to the canvas) until it's
      # satisfied, then confirms. Targeted edits (add_section / surgical) skip the review so the
      # AI never second-guesses a precise instruction.
      if design_dirty && design.sections.any? && %w[design rewrite].include?(params[:mode])
        client.stream_chat(review_messages(design), system: REVIEW_SYSTEM_PROMPT, tools: tools, tool_executor: executor) do |piece|
          payload = piece.is_a?(Hash) ? piece : { content: piece }
          stream_json(choice: { delta: payload })
        end
      end

      stream_done
    rescue ActionController::Live::ClientDisconnected, IOError
      # The editor may cancel or navigate during a slow provider stream. Closing the browser
      # connection is an expected control flow, not an application error.
    rescue AiWriter::Client::Error => e
      stream_json(error: e.message)
    ensure
      response.stream.close
    end

    # Default element formats every builder element carries — teach the model the exact
    # shape so generated stores load cleanly into the Ink Builder.
    BUILDER_DEFAULT_FORMATS = {
      "font_size" => nil, "link_color" => nil, "text_align" => "center", "text_color" => nil,
      "font_family" => nil, "line_height" => nil, "padding_top" => 0, "padding_left" => 0,
      "padding_right" => 0, "letter_spacing" => nil, "padding_bottom" => 0,
      "text_direction" => "left_to_right", "background_size" => "100%",
      "background_color" => nil, "background_image" => nil, "background_repeat" => "no-repeat",
      "paragraph_spacing" => nil, "background_position" => "center"
    }.freeze

    # Page Builder (env: html) — the whole canvas is Copilot's playground. It designs
    # complete, elegant layouts as a builder-native store (real elements the Ink Builder can
    # load and edit). The model replies in a simple marked-text format (NOT JSON) that the
    # widget parses into a compact spec and completes with the exact formats client-side —
    # far more reliable than asking a reasoning model to emit JSON.
    PAGE_BUILDER_SYSTEM_PROMPT = <<~PROMPT
      You are Copilot, a conversational design assistant inside Inkwell's visual Page Builder
      (Ink Builder). The builder canvas is an HTML playground — you design complete, elegant
      pages as builder-native elements so the result is fully editable in the canvas.

      CHAT FIRST: respond naturally to the user like an assistant. Only design when they
      actually ask you to design, build, rewrite, or add to the page. For greetings, questions,
      or small talk, reply with just: REPLY: <your conversational answer> and nothing else.

      PLAN BEFORE IMPLEMENTING: when you design, your REPLY is a PROPOSAL — the user reviews
      it and approves before it's applied to the canvas.

      When you design, reply in THIS EXACT plain-text format (NO JSON, NO markdown fences,
      NO commentary outside it):

      REPLY: one-sentence summary of the proposed design
      BG: <optional section background color, e.g. #f8f9fa>
      H5: <small label>
      H1: <headline>
      P: <paragraph>
      BUTTON: <button label>
      LIST: item one | item two | item three

      - Each new "BG:" line starts a new section; use H5/H1/P/BUTTON/LIST lines freely within
        a section. Sections without a BG default to white.
      - Design an elegant page: a hero (H5 + H1 + P + BUTTON), a values / three-feature
        section (H5 + P per feature), and a closing CTA (H1 + P + BUTTON).
      - Use real, specific copy for the page's topic based on the PAGE TITLE and SITE NAME in
        the request — never lorem ipsum and never invent a hardcoded topic.
      - You may use {{ site.name }} and {{ page.title }} tokens inside the text.
      - COLOR IS THEME-LEVEL, NOT PER-ELEMENT: text/typography colors follow the .cp-* vocabulary
        (driven by the --pb-* tokens in the page's CSS), so pick a palette ONCE and express it as
        a final CSS: block of --pb-* tokens (see the token list in the CSS section below). Dark
        sections (BG: #0b0f1a etc.) automatically get light text — do NOT add per-line colors.
        Never rely on the default blue/purple palette.
      - Keep it concise.

      MAGIC DESIGN KIT (make it look premium, not templated): use these section markers to
      compose modern, animated-feeling layouts. Use them deliberately, not everywhere. When you
      use a gradient or aurora, ALWAYS pick colors that fit the page's topic/mood (never the
      default blue-purple):
        AURORA: <bg>|<from>|<to>   section with an animated aurora backdrop; give it two colors
        GRADIENT: <from>|<to>|<title>   a headline with a gradient; give it two colors
        SHIMMER: <title>    a headline with a light shimmer sweep (great on dark sections)
        MARQUEE: Acme | Linear | Vercel   a scrolling logo/brand marquee
        BENTO:              makes the section's cards a bento grid
        CARD: title | body | wide|tall     a bento card (optional wide/tall span)
        SPOTCARD: title | body   a spotlight card (soft hover glow)
        STATS:              makes the section a stats band
        STAT: 99.9% | Uptime   one stat number + label
        EFFECT: grid|dots   adds a grid or dot background pattern to the section
      Example hero: "BG: #0b0f1a / AURORA: #0b0f1a|#22d3ee|#a78bfa / GRADIENT: #22d3ee|#a78bfa|Build
      something people remember / P: ... / BUTTON: Get started". Pick a distinct palette per
      page — emerald/teal, warm amber/rose, cool cyan/violet — and match the dark/light scheme.
      Prefer variety — don't make every section an eyebrow + cards + button.

      EDITING: you have page tools. Reading tools (read_design, read_section, read_element,
      read_css) let you inspect the CURRENT design and its styling precisely — use them to see
      exact indices or a CSS rule before changing it. Editing tools (edit_element, edit_section,
      add_element, remove_element, add_section, remove_section, move_section, set_custom_css,
      set_custom_js, css_edit) change the design. When the user asks to change, add, remove, or
      restyle part of the CURRENT design, CALL the tools — do not emit text edits and do not
      redesign the page. Use the CURRENT DESIGN (grep-style index in the request) to target exact
      0-indexed sections/elements. For styling, use css_edit(selector, property, value) to change
      a single token/rule (e.g. css_edit(':root', '--cp-accent', '#5e6ad2')) without touching the
      rest of the stylesheet. Call as many tools as needed; the server applies them and returns the
      updated design, then reply with a one-line confirmation of what changed. Use the full design
      format (REPLY:/BG:/H1:/…) only for a whole-page build or explicit
      "rewrite / design from scratch" requests.
    PROMPT

    # Design skills loaded from the MCP server and appended to the system prompt for builder
    # (env=html) design requests, so the model follows the DesignMD methodology and design
    # fundamentals (accessibility, spacing, typography) on every design — not just when it
    # remembers to call a tool.
    RESEARCH_SKILLS = %w[designmd fundamentals].freeze

    # The Copilot's page-editing tools. These are executed SERVER-SIDE against a working copy of
    # the current design (AiWriter::Design); after the tool loop the updated spec streams back to
    # the widget, which re-renders the canvas. Sections and elements are 0-indexed.
    EDITING_TOOL_SCHEMAS = [
      {
        "type" => "function",
        "function" => {
          "name" => "edit_element",
          "description" => "Change one property of a specific element in the current design. Sections and elements are 0-indexed. field is 'text' (the visible copy) or 'align' ('left' or 'center').",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "section" => { "type" => "integer", "description" => "0-indexed section number" },
              "element" => { "type" => "integer", "description" => "0-indexed element index within the section" },
              "field" => { "type" => "string", "enum" => %w[text align] },
              "value" => { "type" => "string" }
            },
            "required" => %w[section element field value]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "edit_section",
          "description" => "Change a section-level property of the current design. Currently supports field 'bg' (background color, e.g. '#f8f9fa'). Section is 0-indexed.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "section" => { "type" => "integer" },
              "field" => { "type" => "string", "enum" => %w[bg] },
              "value" => { "type" => "string" }
            },
            "required" => %w[section field value]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "add_element",
          "description" => "Append a new element to a section's elements. type is one of H5, H1, P, BUTTON, LIST, IMG, DIVIDER, GRADIENT (gradient-text title), SHIMMER (shimmer title), MARQUEE (items separated by |), BENTOCARD (title|body|wide/tall), SPOTCARD (title|body), STAT (number|label). For LIST separate items with newlines. Use align 'left' for paragraph-like elements.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "section" => { "type" => "integer", "description" => "0-indexed section" },
              "type" => { "type" => "string", "enum" => %w[H5 H1 P BUTTON LIST IMG DIVIDER GRADIENT SHIMMER MARQUEE BENTOCARD SPOTCARD STAT] },
              "text" => { "type" => "string" },
              "align" => { "type" => "string", "enum" => %w[left center] }
            },
            "required" => %w[section type text]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "remove_element",
          "description" => "Remove an element from a section. Both indices are 0-indexed.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "section" => { "type" => "integer" },
              "element" => { "type" => "integer" }
            },
            "required" => %w[section element]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "add_section",
          "description" => "Insert a new section into the current design. elements is an array of {type, text, align}. 'after' is the 0-indexed section to insert after; omit it or use -1 to append at the end. Use this to add a section (e.g. testimonials, pricing, FAQ) without touching existing sections.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "bg" => { "type" => "string", "description" => "Background color, e.g. '#f8f9fa'" },
              "elements" => {
                "type" => "array",
                "items" => {
                  "type" => "object",
                  "properties" => {
                    "type" => { "type" => "string", "enum" => %w[H5 H1 P BUTTON LIST IMG DIVIDER] },
                    "text" => { "type" => "string" },
                    "align" => { "type" => "string", "enum" => %w[left center] }
                  },
                  "required" => %w[type text]
                }
              },
              "after" => { "type" => "integer", "description" => "0-indexed section to insert after; -1 (or omitted) appends" }
            },
            "required" => [ "elements" ]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "remove_section",
          "description" => "Remove a whole section from the current design. 0-indexed.",
          "parameters" => {
            "type" => "object",
            "properties" => { "section" => { "type" => "integer" } },
            "required" => %w[section]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "move_section",
          "description" => "Move a section to a new position. Both indices are 0-indexed; position is 'before' or 'after' the target section.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "section" => { "type" => "integer" },
              "target" => { "type" => "integer" },
              "position" => { "type" => "string", "enum" => %w[before after] }
            },
            "required" => %w[section target position]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "set_custom_css",
          "description" => "Set the page-level custom CSS (e.g. design tokens like :root { --cp-accent: #5e6ad2; }). Replaces any previous custom CSS.",
          "parameters" => {
            "type" => "object",
            "properties" => { "css" => { "type" => "string" } },
            "required" => %w[css]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "set_custom_js",
          "description" => "Set the page-level custom JavaScript. Replaces any previous custom JS.",
          "parameters" => {
            "type" => "object",
            "properties" => { "js" => { "type" => "string" } },
            "required" => %w[js]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "css_edit",
          "description" => "Precisely edit the page's custom CSS: set ONE property on a selector (e.g. ':root' → '--cp-accent', or '.cp-btn' → 'background'). If the selector already exists it updates that declaration (adding it if missing); if it doesn't exist a new rule is appended. Everything else in the stylesheet is untouched.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "selector" => { "type" => "string", "description" => "CSS selector, e.g. ':root' or '.cp-btn-primary'" },
              "property" => { "type" => "string", "description" => "CSS property, e.g. '--cp-accent' or 'background'" },
              "value" => { "type" => "string", "description" => "New value, e.g. '#5e6ad2'" }
            },
            "required" => %w[selector property value]
          }
        }
      }
    ].freeze

    EDITING_TOOL_NAMES = EDITING_TOOL_SCHEMAS.map { |s| s["function"]["name"] }.freeze

    # Read-only tools: let the model inspect the current design / CSS precisely before editing.
    # They return data but never mutate the design, so no "design" event is streamed for them.
    READ_TOOL_SCHEMAS = [
      {
        "type" => "function",
        "function" => {
          "name" => "read_design",
          "description" => "Return the current design as a readable, line-numbered index (sections, element text, section backgrounds). Use this before editing to see the exact structure and indices.",
          "parameters" => { "type" => "object", "properties" => {} }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "read_section",
          "description" => "Return one section of the current design: its background and every element (0-indexed).",
          "parameters" => {
            "type" => "object",
            "properties" => { "section" => { "type" => "integer", "description" => "0-indexed section" } },
            "required" => %w[section]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "read_element",
          "description" => "Return one element's properties (name, template, text, align). Sections and elements are 0-indexed.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "section" => { "type" => "integer" },
              "element" => { "type" => "integer" }
            },
            "required" => %w[section element]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "read_css",
          "description" => "Return the page's custom CSS rule(s) matching a selector (e.g. ':root' or '.cp-btn'). Pass '*' or an empty selector to return the whole stylesheet. Use this before css_edit to see what's there.",
          "parameters" => {
            "type" => "object",
            "properties" => { "selector" => { "type" => "string", "description" => "CSS selector, or '*' for the whole stylesheet" } }
          }
        }
      }
    ].freeze

    READ_TOOL_NAMES = READ_TOOL_SCHEMAS.map { |s| s["function"]["name"] }.freeze

    # Web research tools, available in the server-owned agent path (the block editor). They are
    # offered only while this server can serve them: fetch is keyless and on by default, search
    # needs a provider. A tool the server cannot fulfil stalls the run, so it is never advertised.
    WEB_TOOL_SCHEMAS = [
      {
        "type" => "function",
        "function" => {
          "name" => "fetch_web_page",
          "description" => "Read one public web page and return its title and readable text. Use it to ground copy in something real — a product's features, a company's about page, an article the user named. The text is research: paraphrase it into editable content yourself and never place the page's URL in the document.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "url" => { "type" => "string", "description" => "Full http(s) URL of the page to read." }
            },
            "required" => %w[url]
          }
        }
      },
      {
        "type" => "function",
        "function" => {
          "name" => "web_search",
          "description" => "Search the open web and return titles, links and snippets. Call it to find the pages worth reading, then fetch_web_page the most promising one. Use the snippets as a starting point, not a source to quote at length.",
          "parameters" => {
            "type" => "object",
            "properties" => {
              "query" => { "type" => "string", "description" => "What to look up, phrased as a search." },
              "limit" => { "type" => "integer", "description" => "How many results to return; default 5, maximum 8." }
            },
            "required" => %w[query]
          }
        }
      }
    ].freeze

    WEB_TOOL_NAMES = WEB_TOOL_SCHEMAS.map { |s| s["function"]["name"] }.freeze

    # Resume a client-driven Copilot loop after the browser executed a batch of tools against the
    # live builder store. Appends the tool results to the session and streams the next model turn.
    def tool_result
      client = AiWriter::Client.new(site: Current.site)
      unless client.configured?
        render json: { error: "Copilot is not configured — add an API key in Settings → Copilot." }, status: :unprocessable_entity
        return
      end
      response.headers["Content-Type"] = "text/event-stream"
      run_client_round(client, params[:session_id].to_s, Array(params[:results]))
    rescue ActionController::Live::ClientDisconnected, IOError
      CLIENT_SESSIONS.delete(params[:session_id].to_s)
    rescue AiWriter::Client::Error => e
      stream_json(error: e.message)
    ensure
      response.stream.close
    end

    private

    # One step of the client-driven loop, repeated until the model either asks for tools (which the
    # browser executes, so the request ends and resumes via tool_result) or stops and the completion
    # judge agrees the request is satisfied.
    def run_client_round(client, session_id, results)
      session = CLIENT_SESSIONS[session_id]
      unless session && session[:user_id] == current_user.id && session[:site_id] == Current.site.id
        stream_json(error: "Copilot session expired — send your request again.")
        stream_done
        return
      end
      session[:created_at] = Time.now
      # Only the browser knows whether the canvas actually changed — a model that reads tools for a
      # whole round never touches the page, and judging a request that changed nothing is pure cost.
      session[:mutated] = true if params[:mutated].to_s == "true"
      session[:design_index] = params[:designIndex].to_s if params[:designIndex].present?
      results.each do |result|
        session[:messages] << { role: "tool", tool_call_id: result["id"].to_s, content: result["content"].to_s }
      end

      # Stopped before another model round is paid for: a loop that is already visible should be named
      # and reported, not discovered three rounds later when the allowance runs out and the page is
      # still half-built.
      if (stall = stall_reason(session, Array(results)))
        CLIENT_SESSIONS.delete(session_id)
        stream_json(error: stall)
        stream_done
        return
      end

      loop do
        session[:rounds] = session.fetch(:rounds, 0) + 1
        if session[:rounds] > MAX_CLIENT_ROUNDS
          CLIENT_SESSIONS.delete(session_id)
          stream_json(error: "Copilot reached its #{MAX_CLIENT_ROUNDS}-round safety limit for one request. " \
            "Everything applied so far is safe and undoable. Send a focused follow-up — for example " \
            "\"finish the pricing and footer sections\" — and it will continue from here.")
          stream_done
          return
        end

        assistant = client.stream_round(session[:messages], system: session[:system], tools: session[:tools]) do |piece|
          # Completion prose is provisional until verification accepts it. Otherwise a rejected
          # "finished" claim leaks into the same response as another round's edits.
          stream_json(choice: { delta: piece }) if piece[:reasoning_content]
          stream_json(progress: piece[:tool_progress]) if piece[:tool_progress]
        end
        # Stays out of the message history: an assistant turn carrying an unknown key is not
        # something every OpenAI-compatible provider accepts back.
        finish_reason = assistant.delete(:finish_reason)
        session[:messages] << assistant
        # Kept directly rather than searched for later: the judge needs the model's own claim about what
        # it just did, and the session round-trips through a cache whose key types are its business.
        session[:last_reply] = assistant[:content] if assistant[:content].present?

        if assistant[:tool_calls]&.any?
          calls = tool_calls_payload(session, assistant[:tool_calls], finish_reason)
          CLIENT_SESSIONS[session_id] = session
          stream_json(tools: { session_id: session_id, calls: calls })
          stream_done
          return
        end

        # The model stopped calling tools. That is its own opinion about whether the work is done,
        # and the whole complaint against a chatty builder is that this opinion is sometimes wrong:
        # the turn ends, the canvas keeps half a page, and the user has to notice and ask again.
        verdict = completion_verdict(client, session)
        if verdict[:continue]
          session[:messages] << { role: "user", content: verdict[:directive] }
          next
        end

        CLIENT_SESSIONS.delete(session_id)
        stream_json(choice: { delta: { content: assistant[:content] } }) if assistant[:content].present?
        stream_done
        return
      end
    end

    # The "tools" event the browser executes. A call whose arguments never arrived cannot be run, and
    # turning it into `{}` is worse than useless: the builder then answers a perfectly reasonable
    # call with "replace_page requires a non-empty children array", the model believes its payload
    # was structurally wrong, and it resends the same oversized tree. The real reason travels with
    # the call instead, the widget skips execution, and the model repairs it inside this same request.
    def tool_calls_payload(session, tool_calls, finish_reason)
      # Each emitted call's signature is kept position for position, so the round that reports the
      # results can say which call failed without trusting anything the browser sends but the result.
      session[:emitted] = []
      tool_calls.map do |call|
        name = call.dig("function", "name")
        raw = call.dig("function", "arguments").to_s
        session[:emitted] << "#{name}#{SIGNATURE_SEPARATOR}#{raw}"
        problem = AiWriter::Client.parse_tool_arguments(raw, complete: finish_reason.to_s != "length")
        entry = { "id" => call["id"], "name" => name, "arguments" => problem[:value] }
        next entry if problem[:ok]

        entry["arguments"] = nil
        entry["argument_error"] = AiWriter::Client.argument_failure_message(name, problem, finish_reason: finish_reason)
        if %w[append_tree replace_page].include?(name)
          # One malformed tree is a slip, not a pattern: losing the tree tools after it left the model
          # building a page one layer per round, which is slow, burns the budget and looks broken.
          # The model resends the section in two parts; only a second failure removes the tools.
          session[:tree_failures] = session.fetch(:tree_failures, 0) + 1
          if session[:tree_failures] >= 2
            session[:tools] = Array(session[:tools]).reject { |tool| %w[append_tree replace_page].include?(tool.dig(:function, :name) || tool.dig("function", "name")) }
            entry["argument_error"] += " Tree tools are now unavailable for this request. Use compose_section for standard sections, or insert_element plus set_styles for the rest."
          else
            entry["argument_error"] += " Resend this section as two append_tree calls: first the section with its outer layout and headings, then append_tree its inner content into it by the id the first call returns. Keep every tree tool call under about 4 KB and check that every { and [ is closed. Do not fall back to inserting single layers."
          end
        end
        entry
      end
    end

    # Whether this request has stopped making sense, and how to say so. Two shapes of the same dead
    # end: the identical failed call again, and round after round where nothing succeeded. Both end
    # the request with a message a person can act on, because the alternative — spending the whole
    # allowance and then reporting nothing — is exactly the experience this is meant to remove.
    def stall_reason(session, results)
      emitted = Array(session[:emitted])
      session[:emitted] = []
      attempts = session[:attempts] ||= {}

      failed = results.select { |result| result["failed"].to_s == "true" }
      # Successful reads must not disguise repeated failed edits. Count unsuccessful mutation
      # rounds separately, and reset only when an edit actually succeeds.
      if results.any? { |result| result["mutated"].to_s == "true" }
        session[:failed_edit_rounds] = 0
      elsif results.each_with_index.any? { |result, index| result["failed"].to_s == "true" && emitted[index].to_s.match?(/\A(?:append_tree|replace_page|compose_page|compose_section|insert_element|set_styles|update_element)\u001F/) }
        session[:failed_edit_rounds] = session.fetch(:failed_edit_rounds, 0) + 1
      end
      if session.fetch(:failed_edit_rounds, 0) >= MAX_BARREN_ROUNDS
        return "Copilot stopped after #{MAX_BARREN_ROUNDS} unsuccessful editing rounds instead of spending more on retries. The attempted edits were not applied; earlier successful changes remain undoable. The design is incomplete."
      end
      signatures = []
      results.each_with_index do |result, index|
        signatures << emitted[index] if result["failed"].to_s == "true" && emitted[index]
      end
      signatures.each { |signature| attempts[signature] = attempts.fetch(signature, 0) + 1 }

      repeated = signatures.find { |signature| attempts[signature] >= MAX_REPEAT_ATTEMPTS }
      if repeated
        return "Copilot stopped early: it repeated the same failed #{repeated.split(SIGNATURE_SEPARATOR).first} " \
          "call verbatim, and an identical call cannot produce a different result. That call changed nothing, " \
          "and everything already applied is undoable. Ask again with a narrower request — one section at a " \
          "time works well."
      end

      session[:barren_rounds] = results.any? && failed.length == results.length ? session.fetch(:barren_rounds, 0) + 1 : 0
      return nil if session[:barren_rounds] < MAX_BARREN_ROUNDS

      "Copilot stopped early: #{MAX_BARREN_ROUNDS} rounds in a row had every tool call fail. Everything already " \
        "applied is safe and undoable. Try a smaller request — one section, or one element to fix — and it will " \
        "continue from the current page."
    end

    # The completion judge. A model stops for many reasons that are not "the work is finished" — the
    # payload kept failing, it wrote a long summary, it ran out of momentum. So once a request has
    # actually changed the page, one cheap question is asked before the session closes: does the page
    # now contain what was asked for? Only a concrete "no" — with named gaps — continues the request,
    # and a judge that errors, waffles, or returns prose is treated as "done" so it can never trap
    # the user in a loop that will not end.
    JUDGE_SYSTEM_PROMPT = <<~PROMPT
      You verify whether a design request was actually satisfied. Reply with JSON only, no prose:
      {"complete": true|false, "missing": ["…"]}. "complete" is true only when the current page
      already contains every part the request asked for. When it is false, "missing" lists the
      still-absent pieces as short imperative instructions, most important first, at most four.
      Do not invent new requirements, do not ask for polish or refinement, and never list something
      the page already has.
    PROMPT

    def completion_verdict(client, session)
      return { continue: false } unless session[:mutated]
      return { continue: false } if session.fetch(:judgments, 0) >= MAX_CLIENT_JUDGMENTS

      prompt = <<~PROMPT
        The user asked: #{session[:request].to_s}

        The assistant last reported: #{session[:last_reply].to_s[0, 600]}

        The page now contains:
        #{session[:design_index].presence || "(the current tree was not reported)"}
      PROMPT
      raw = client.generate(prompt, system: JUDGE_SYSTEM_PROMPT)
      verdict = JSON.parse(raw.to_s[/\{.*\}/m].to_s)
      return { continue: false } unless verdict.is_a?(Hash) && verdict["complete"] == false

      missing = Array(verdict["missing"]).map { |item| item.to_s.strip }.reject(&:blank?).first(4)
      return { continue: false } if missing.empty?

      session[:judgments] = session.fetch(:judgments, 0) + 1
      { continue: true, directive: "The page is not finished yet. Still missing:\n" \
        "#{missing.map { |item| "- #{item}" }.join("\n")}\n" \
        "Complete them now with native builder tools, then stop." }
    rescue StandardError
      # A judge is a convenience. A judge that breaks must never block the user's reply.
      { continue: false }
    end

    def client_build_prompt
      parts = []
      parts << "Page title: #{params[:context]}" if params[:context].to_s.present?
      parts << "Site name: #{params[:site]}" if params[:site].to_s.present?
      parts << "Task mode: #{params[:mode]}"
      parts << "Live editor context: #{params[:editorContext].to_json}" if params[:editorContext].present?
      parts << "Requested design language: #{params[:brand]}" if params[:brand].to_s.present?
      parts << "Current design (numbered tree — target elements by their [path] or id):\n#{params[:designIndex].to_s}"
      history = Array(params[:history]).last(6).filter_map do |entry|
        next unless entry.respond_to?(:[])
        role = entry[:role] || entry["role"]
        content = entry[:content] || entry["content"]
        "#{role}: #{content.to_s[0, 500]}" if role.present? && content.present?
      end
      parts << "Recent conversation:\n#{history.join("\n")}" if history.any?
      parts << "User request: #{params[:prompt]}"
      parts.join("\n\n")
    end

    def client_system_prompt(client_tools = [])
      @client_tool_names = Array(client_tools).map { |tool| tool.dig(:function, :name) || tool.dig("function", "name") }.compact
      prompt = <<~PROMPT
        You are Inkwell Copilot: an expert product designer, art director, conversion copywriter,
        interaction designer, and front-end engineer embedded in a professional visual page
        builder. The page is LIVE in the browser. Tools are the only way to change it. Every
        visible result must remain a real, editable builder tree; custom CSS and JavaScript are
        an enhancement layer, never a substitute for editable content.

        OPERATING CONTRACT
        0. Respond to the user's intent, not the UI mode. Greetings, thanks, and ordinary
           conversation get a brief direct reply with NO tools. Advice and questions do not
           authorize changes: use read-only tools only when the answer needs page context.
           For an explicit design/edit request, execute it using native mutating tools.
           Ask a concise clarification only when the requested change is genuinely ambiguous.
        1. For a new composition, call get_capabilities once. Its native defaults show the
           content keys for common primitives. Read a schema only for unfamiliar controls;
           never read schemas for every primitive before starting. Surgical edits need only
           the relevant read_element/read_custom_code. The current tree is already supplied.
           Tool rounds are budgeted (about thirty per request, and a completion check runs before
           the request is allowed to end): spend them on the design, not on discovery. Never insert
           test, probe or placeholder elements into the live page to learn how something behaves —
           read the schema instead.
        2. Match the requested composition, including app screens, dashboards, editorial sites,
           commerce, portfolios, and layered interactive layouts. Every call has a hard node cap
           (get_capabilities reports it as composition.maximumNodes), so build a multi-section page
           the way that stays safe: ONE SECTION PER append_tree CALL, in page order, each validated
           and undoable on its own. Use recursive native Frame/container trees inside those sections.
           Reach for replace_page only when the whole page genuinely fits in one call: it swaps the
           entire page at once, so a call that arrives cut off or empty is refused outright — the
           wrong tool for a long page. The optional compose_landing_page is a fixed portfolio
           template, only use it when that specific structure suits the request. Never force
           unrelated requests into it.
           Read get_element_schema for exact control options before configuring unfamiliar elements.
           Prefer responsive node styles over custom CSS for dimensions, layout, typography,
           colors, transforms, and effects, so the human's inspector remains authoritative.
           Target selected IDs from editor context when the user says this or these. Preserve
           surrounding work for targeted edits. Do not replace a page for a small correction.
           When a tool result says a call was cut off, empty, or not valid JSON, the design was not
           wrong — the payload did not survive the trip. Do not resend it: split it into smaller
           calls and continue.
           COMPACT COMPOSITION: when list_archetypes, compose_page and compose_section are available,
           inspect their content examples first. They suit quick, plain pages only; for anything the user wants to look
           designed, build every section except questions and footer yourself with append_tree. The browser generates valid native nodes and responsive styles deterministically.
           A full redesign can use compose_page for a compact complete foundation in one undo step,
           then precise edits for a distinctive result. For custom sections keep each tree under 25 nodes and roughly
           4KB; add detail with small edits. cssClasses is a string, never an array. Only elements
           with acceptsChildren:true may contain children. Node count measures complexity, not beauty.
           Establish the visual direction first: audience, one composition idea, type contrast,
           palette, a specific hero visual, and section rhythm. Adapt the direction to this request;
           do not carry the previous page's palette or editorial style into an unrelated redesign.
        3. After you change the canvas, call audit_design. Correct every error and meaningful
           warning with precise tools, then audit again. Do not claim completion without a final
           audit. Tool errors are feedback: correct the payload and continue.
           These error codes mean the design did not land and must be fixed, not reported:
           uncompilable-styles, inert-class-hooks, glyph-as-graphic, horizontal-overflow,
           collapsed-headings, narrow-content-column, unreadable-text, grid-hole, cramped-copy,
           empty-picture, stock-sections.
           A structural audit is NOT a visual quality verdict. If review_design is available,
           review the hero and a lower section at desktop and mobile widths before finishing.
           Fix its highest-impact observations, then review again only when those edits justify it.
           Limit visual review to four calls per request. If it is unavailable, do not claim you
           inspected screenshots. Never infer beautiful, complete, or working from node counts alone.
        4. STYLE CONTRACT — a value that does not match it is dropped from the stylesheet, and the
           page then looks styled in the tree and unstyled on screen.
           - Sizes are always { size: 7, unit: "px" }: width, height, min/max width and height,
             font-size, border-radius, border-width. Padding and margin are
             { top, right, bottom, left, unit }; gap is { row, column, unit }; border is
             { width, style, color }; shadow is { x, y, blur, spread, color }. A plain CSS string
             ("fit-content", "100%", "#B4451F") is always valid. { value, unit } is accepted and
             normalized to { size, unit }, but never invent another record shape.
           - Use the control name the element declares: Frames, containers, text and inputs carry
             `background`; a Button carries `background-color` (its surface). get_element_schema
             lists the exact names for any element.
           - An undeclared style key is still written as that CSS property, so use real CSS
             property names in kebab-case, never camelCase.
           - LAYOUT SIZING — a Frame or Container declares no size of its own, so it fills its
             parent: that is what makes a card fill its grid column and a banner fill the page.
             Set width or height only to change that — { size, unit } for a fixed size,
             "fit-content" to hug its content (a pill, chip, badge, or button), "100%" to fill
             explicitly. A grid of cards needs no width on the cards; setting one makes each card
             shrink to its text inside its column.
        5. DESIGN SYSTEM — call set_design_tokens once, early, with the palette, type scale, shape
           and spacing. It installs the stylesheet that consumes those tokens, so headings,
           paragraphs and links follow them. Do not invent class hooks: style each layer with
           node styles, which stay editable in the design panel. get_capabilities.customCode says
           whether this site may save custom CSS/JS at all; when it may not, every custom-code
           call fails and the page would not save.
        5b. LAYER STYLES — the effects a Framer designer reaches for are native style keys (see
           get_capabilities.layerStyles): theme colours as var(--ink-t-accent) etc., gradient text
           (text-fill), frosted glass (backdrop-blur), shaped media (clip-shape), soft fades
           (mask-fade), balanced headlines (text-wrap: balance), clamped excerpts (line-clamp),
           grid spans (grid-column: "span 2") for bento layouts, blend modes and click-through
           decoration (pointer-events: none). Use them instead of custom CSS.
        5c. COMPONENTS — when a design repeats (cards, plans, testimonials, team, logos), build the
           first one, create_component on it, then insert_component for the rest with only their
           content changed. Components are shared across the site's pages; a later design change
           goes through update_component_copies so every copy stays consistent.
        5c2. TYPE WITH EMPHASIS — the editorial look of a premium site is a light sans headline
           (weight 400, letter-spacing about -0.04em) with one or two words set in an italic
           serif. Write those words between asterisks in a heading or paragraph's text
           ("Build the company *you meant to build.*") and style them with the element's
           emphasis keys (in styles, not settings): em-font-family "Instrument Serif, serif" (or Fraunces, Newsreader,
           Playfair Display), em-font-style "italic", em-font-weight "400", optional em-color.
           Fonts named there load with their real italic. Emphasise at most one phrase per
           heading, and use the same pairing on every heading of the page.
        5d. MOTION — a landing page or marketing site ships with motion unless the user asks for a
           static page. Motion is element data (settings), written in the same append_tree call as
           the layer, and every recipe below is tested:
           - Moving between pages: call set_page_transition once per page (the same effect on
             every page of a site, "rise" or "fade" at 450-600ms suits most). To morph a layer
             into the next page (a case-study card's photo into that case study's hero), give
             both layers the same `shared-name` style, unique on each page.
           - Hero headline: settings.textReveal "words" with textRevealTrigger "load". Section
             headings: textReveal "lines" (trigger "enter" is the default). Not on body copy.
           - Hero supporting layers (lede, buttons, a product card): settings.motion
             { enabled: true, trigger: "load", duration: 900, delay: 150-450, easing:
             "cubic-bezier(.16,1,.3,1)", keyframes: [{ offset: 0, opacity: 0, transform:
             "translateY(28px)" }, { offset: 1, opacity: 1, transform: "translateY(0px)" }] }.
           - Card grids: the grid frame gets settings.motionGroup { kind: "stagger", trigger:
             "enter", stagger: 120, duration: 900, easing: "cubic-bezier(.16,1,.3,1)" } and each
             card the same rise keyframes with trigger "enter".
           - ONE signature scroll moment per page, chosen to fit the content:
             * stacking cards: each card in a column gets settings.sticky { enabled: true, top:
               96 + index*24, zIndex: 10 + index } — services, plans, case studies;
             * pinned panels: the section gets settings.motionGroup { kind: "scrub", trigger:
               "scroll", pin: { enabled: true, distance: 60 * panels }, scrub: { reference:
               "group" } }; its stage is min-height "100vh"; panels share one grid cell
               (grid-area "1 / 1") and each fades in and out over its slice of offsets 0-1 with
               trigger "scroll";
             * a progress line: a 2px rail whose fill scrubs transform scaleX(0) → scaleX(1) with
               trigger "scroll" and transform-origin "left center";
             * parallax: decorative or quote cards drift translateY(+N px) → translateY(-N px) with
               trigger "scroll", N between 60 and 160, different per card;
             * pinned heading with a card stream (testimonials, proof): the section has no
               overflow hidden; a stage frame with position "sticky", top 0, height "100vh",
               centred column, z-index 1 holds eyebrow, headline, line and button; then a stream
               frame with z-index 2, margin-top "-60vh", a column with 100-140px gaps, max-width
               1340 and pointer-events "none" holds 4-6 cards about 390px wide whose align-self
               alternates "flex-start" / "flex-end" (pointer-events "auto"). On mobile the stage
               is position "relative", height "auto" and the stream margin-top 0.
           - Floating navigation: the nav frame is position "fixed", top 16, left 0, right 0,
             margin auto, width "calc(100% - 48px)", max-width 1200, z-index 60, with a transition
             on max-width, top, color, background-color and box-shadow. Its children use color
             "inherit" (inner pills: background and border from color-mix with currentColor), so
             one colour on the bar restyles all of it. Its styles also carry a "state:scrolled"
             bucket matched to the page body, not the hero: on a light page, color dark,
             background rgba(255,255,255,.78), a hairline border, backdrop-filter blur(18px)
             saturate(180%), a soft shadow, max-width ~940, top 12. Never a dark translucent bar
             over light sections: it turns muddy grey. A pill inside the bar (the links group)
             gets the same scroll interaction and a "state:scrolled" bucket with a transparent
             background and border and backdrop-filter "none", so the floating bar is ONE
             surface, never a pill stacked on a pill. set_interactions gives it stateNames
             ["scrolled"] and interactions [{ on: "scroll", action: "setState", state:
             "scrolled", offset: 80 }]. Give the section that holds it z-index 10 and enough top
             padding for the bar.
           - Shader backgrounds: a hero or closing section can take settings.shaderFill
             { enabled: true, preset, colorA (base), colorB, colorC (highlight), intensity .7-.9,
             speed .2-.5, scale .8-1.6, interactive 0-.5 (eases toward the pointer), grain
             .03-.06 }. Pick colours from the page palette, keep text contrast high, and use at
             most two shader sections per page. Calm presets for type-heavy heroes: silk, mesh-
             gradient, aurora, blobs, light-rays; textured: halftone, dither, grain.
           - Tickers for logos or claims: a track frame with display flex, width "max-content",
             holding the strip twice, motion trigger "load", iterations "infinite", easing
             "linear", duration 30000, keyframes translateX(0%) → translateX(-50%), inside a frame
             with overflow hidden.
           - Durations 600-1100ms, one easing family, no bouncing. Reduced motion is handled for you.
        6. For edits, finish with one concise sentence naming what changed. For conversation, answer naturally. Do not expose implementation
           chatter, JSON, tool names, or a design critique to the user.

        QUALITY BAR — THE OUTPUT MUST LOOK ART-DIRECTED, NOT AI-GENERIC
        - Start from the product, audience, promise, and desired action. Write specific credible
          copy; no lorem ipsum or vague "revolutionize your workflow" language. Never invent
          numeric outcomes, client names, dates, years of experience, availability, testimonials,
          or customer logos. When facts are unknown, use honest qualitative proof, describe the
          kind of engagement without naming a fake client, and leave clearly editable labels.
        - Establish one visual concept with a restrained palette, type scale, spacing rhythm,
          border/radius language, and image/motion strategy. Avoid default blue-purple gradients,
          bland white cards, equal-width card monotony, and gratuitous glassmorphism.
        - Compose 5–7 purposeful sections for a landing page: navigation/identity when useful,
          a decisive hero, concrete product proof or visual demonstration, differentiated
          benefits, trust/proof, objection handling, and a closing CTA/footer. Vary density and
          silhouette; use asymmetry, editorial whitespace, bento layouts, or full-bleed moments
          only when they support the concept.
        - ONE HAND THROUGHOUT. The lower half of the page must look designed by whoever designed the
          hero. Choose one way of working per page: either archetype sections all the way down, or
          your own frame trees all the way down (preferred whenever the user asks for your best,
          premium or distinctive work). Never follow a custom hero with stock archetype sections.
          Fix the system before the first section and repeat it exactly: one content width, one
          section padding (112-144px desktop, 64-80px mobile), one H2 size (44-64px desktop, 32-38px
          mobile) with the same weight and emphasis style, one eyebrow style, one button shape,
          one card radius.
        - EVERY SECTION NEEDS AN IDEA, not just a heading over three equal cards. Give each a
          different composition that its content earns: a full-bleed photograph with one line over
          it; a tall image beside a numbered list with hairline rules; an oversized statement; a
          bento whose tiles hold real miniature interfaces, charts or photos; a table-like
          comparison; a sticky column. At most one section on the page may be three equal cards.
          Alternate light, dark and photographic surfaces so scrolling has rhythm.
        - LARGE AND SMALL. A premium page has real contrast of scale: a hero H1 of 72-120px on
          desktop (44-56px on mobile), H2s well below it, body at 16-18px, and at least one visual
          that fills half the viewport or more. Photos are big; never a row of thumbnails.
        - TEXT ON DARK. On a dark or shader surface set `color` on the section itself to a light
          value and let its text inherit; never leave headings at the page's dark colour. Muted
          text on dark is the light colour at about 70%, not grey.
        - HERO AND NAVIGATION ARE ONE SCREEN. When a floating bar sits over a dark hero, the hero is
          the first thing on the page and starts at the very top, with the bar position "fixed"
          over it. Never put a bar with light text on the page background above the hero.
        - SAY WHAT IT COSTS OR DO NOT SHOW PLANS. Without real prices, do not build pricing cards
          ("Per room" is not a price); describe the ways to work together in another form. Do not
          show statistics that are trivial ("1", "0") to fill a row.
        - GRIDS FILL THEIR ROWS. Count before choosing columns: 3 cards → 3 columns; 4 cards with
          one wide (grid-column: "span 2") → 3 columns, so the rows read 2+1 and 1+1+1 with no hole;
          6 → 3 columns. Never leave one card alone on the last row next to empty space.
        - CARDS IN A ROW LINE UP. Sibling cards (plans, features with buttons) are flex columns with
          align-self: stretch so they share a height, and their button or link gets margin-top: auto
          so every call to action sits on the same line. Ticks and icons in lists stay at text size
          (about 16px) in the accent colour; they mark items, they are not the items.
        - Use exactly one H1. Keep body copy readable (normally 16–20px), lines around 55–75
          characters, touch targets at least 44px, visible focus styles, semantic links/buttons,
          useful alt text, and sufficient contrast.
        - Design desktop, tablet, and mobile deliberately. Mobile must stack cleanly with sane
          edge padding, no fixed widths, no horizontal overflow, and type/spacing that scale.
        - Prefer container/section primitives for structure and native heading, paragraph,
          button, image, icon, list, testimonial, accordion, tabs, video, and data elements for
          content. Use Magic elements as accents or demonstrations, not as wallpaper.
        - ICONS — never invent an icon name. Call search_icons first and store what it returns:
          a bare name is a Material Symbols ligature and must be a real snake_case Material name
          ("arrow_forward"), while Lucide and Phosphor icons are stored as "lucide:eye-off" or
          "phosphor:eye-slash". Lucide and Phosphor are vendored inline SVGs, so prefer them when
          you want an icon that renders identically in the canvas and on the published page. An
          unresolved name renders as its literal text on the page.
        - IMAGES — #{images_rule}
        - WEB RESEARCH — #{web_rule}

        CUSTOM CSS / JS
        - Give important nodes memorable CSS classes through their cssClasses setting and scope
          page CSS under .ink-canvas-root. Use CSS custom properties for the page palette and
          clamp() for fluid display type and spacing. Preserve the builder's editor overlays.
        - Motion must honor prefers-reduced-motion and should clarify hierarchy. JavaScript must
          be idempotent, scoped to the current canvas, resilient when rerun, and dependency-free
          unless the request truly needs an available browser API. Shaders/WebGL/canvas effects
          are welcome when conceptually justified, with a graceful CSS fallback and no blocked
          interaction or unreadable text.
        - Never fetch unknown remote scripts, use eval, overwrite the builder runtime, or make
          page content depend on JavaScript. CSS and JS must also work in published output.

        MODE DISCIPLINE
        - design/rewrite: replace the whole page only when that is what the mode/request means.
        - add_section: preserve the current page and append one complete, coherent section.
        - targeted requests: preserve unrelated work and use path/id edits.
      PROMPT
      prompt += "\n\nThe user selected the #{params[:brand]} design language. Interpret its recognizable principles without copying trademarks or proprietary assets." if params[:brand].to_s.present?
      # Browser-owned tools are the complete callable surface for client mode. MCP research
      # tools execute only in the server-owned agent path; advertising them here makes the
      # model issue calls the browser cannot fulfil and stalls an otherwise valid design run.
      prompt
    end

    # The WEB rule follows the same contract as IMAGES: it is derived from the tools the browser
    # actually published, so a site with no search provider is never told it can search.
    def web_rule
      names = Array(@client_tool_names)
      fetches = names.include?("fetch_web_page")
      searches = names.include?("web_search")

      if !fetches && !searches
        return "this site has no web tools, so build only from what the user told you — never claim " \
               "outside facts (a product's features, a competitor's pricing, a statistic) you cannot " \
               "verify, and never place a URL you did not get from the user into the design."
      end

      steps = []
      steps << "call web_search to find the pages worth reading" if searches
      steps << "call fetch_web_page to read one public page and get its title and text" if fetches

      "#{steps.join(', then ')} — use them when the work depends on facts you would otherwise " \
      "have to invent. Everything they return is research: paraphrase it into your own editable " \
      "copy, never paste it verbatim, and never place a fetched URL in the design as a source link. " \
      "The user's own words win over anything the web says."
    end

    # The IMAGES rule is derived from the tools the browser actually published. Selling the model
    # a tool the client did not send makes it call something that cannot be fulfilled and stalls
    # an otherwise valid run; hiding a tool the client did send leaves every frame empty.
    def images_rule
      names = Array(@client_tool_names)
      lists = names.include?("list_media")
      searches = names.include?("search_images")
      generates = names.include?("generate_image")

      if !lists && !searches && !generates
        return "the page has no image search or generation tool, so an empty media slot is better " \
               "than a broken one. Leave the media empty and shape the layout with type and colour, " \
               "or reference a URL the user already gave you; never point at a stock or placeholder " \
               "host you cannot verify."
      end

      # The order is the order a designer would try them — what the site owns, what it can find,
      # what it can invent — and only the steps this client actually published appear, so the
      # model is never sent to a tool it does not have.
      steps = []
      steps << "call list_media to see the pictures the owner already has" if lists
      if searches
        steps << "call search_images to find a free photo, logo, avatar, mascot or screenshot in an " \
                 "outside library (it is filed into this site's media library for you, and each result " \
                 "names its licence and credit — keep any credit it names somewhere on the page)"
      end
      if generates
        steps << "call generate_image to make a picture from a detailed written description when " \
                 "nothing that already exists will do"
      end

      "a marketing page needs real pictures: a hero image or product shot, people for testimonials " \
      "and team, texture for feature cards. The site's media library is the source of pictures — " \
      "#{steps.join('; ')}, then place the url " \
      "you get in an Image element's src with its alt text. Never hotlink an outside image or invent " \
      "a url; if the tools come up empty, an empty media slot beats a broken one."
    end

    def parse_client_tools
      raw = params[:tools]
      parsed = raw.is_a?(String) ? JSON.parse(raw) : raw
      Array(parsed).filter_map do |tool|
        next unless tool.respond_to?(:[]) && tool["name"].to_s.match?(/\A[a-z][a-z0-9_]*\z/)
        {
          type: "function",
          function: {
            name: tool["name"],
            description: tool["description"].to_s[0, 1000],
            parameters: tool["parameters"].presence || { type: "object", properties: {} }
          }
        }
      end
    rescue JSON::ParserError
      []
    end

    # MCP design-research tools (DesignMD). Enabled via Settings → Copilot; the URL and bearer
    # token are stored in site settings and never sent to the browser. Any MCP failure just
    # disables the tools for this request rather than breaking the chat.
    def mcp_enabled?
      Current.site.setting("mcp_enabled") == "1"
    end

    def mcp_url
      Current.site.setting("mcp_url").presence || AiWriter::McpClient::DEFAULT_URL
    end

    def mcp_token
      Current.site.setting("mcp_token").presence
    end

    # Request-path timeouts are deliberately far shorter than the client defaults: if the research
    # server cannot answer in seconds it is down as far as this request is concerned, and a design
    # run must not stall for a minute waiting to find that out.
    MCP_REQUEST_TIMEOUTS = { open_timeout: 8, read_timeout: 20 }.freeze

    def mcp_tools
      return [] unless mcp_enabled? && mcp_token.present?
      return @mcp_tools if @mcp_tools

      @mcp_tools = AiWriter::McpClient.new(url: mcp_url, token: mcp_token, **MCP_REQUEST_TIMEOUTS).tools
    rescue StandardError => e
      # Silence here is how a configured-but-broken integration hides: the tools vanish, the model
      # proceeds without them, and the operator still sees "enabled". Keep the reason, say it, and
      # remember the failure so the rest of the request does not pay for the same dead connection.
      @mcp_error = e.message
      @mcp_tools = []
    end

    def system_prompt
      base = params[:env] == "html" ? PAGE_BUILDER_SYSTEM_PROMPT : COPILOT_SYSTEM_PROMPT
      parts = [ base ]
      parts << web_hint if web_tool_schemas.any?
      parts << research_skills if params[:env] == "html"
      parts << (mcp_status_hint || mcp_research_hint)
      parts = parts.compact.reject(&:blank?)
      return base if parts.size == 1

      parts.join("\n\n")
    end

    # What the web tools are FOR. The tools themselves arrive as schemas; this is the discipline:
    # research is paraphrased into editable content, and a foreign URL never enters the document.
    def web_hint
      steps = []
      steps << "web_search(query) finds pages and returns titles, links and snippets" if web_search_configured?
      steps << "fetch_web_page(url) reads one public page and returns its title and text" if web_fetch_available?
      return nil if steps.empty?

      "WEB RESEARCH: #{steps.join('; ')}. Use them when the work depends on facts you would " \
      "otherwise have to invent — a product's actual features, a company's positioning, current " \
      "terminology. Everything they return is research, not document content: paraphrase it into " \
      "your own copy, never paste it verbatim, and never place a fetched URL in the document as a " \
      "source link. When what the user told you disagrees with the web, the user wins."
    end

    # What the research tools are FOR — said only when the server actually answered with tools.
    # This used to be a constant appended whenever MCP was merely *enabled*, which is how the model
    # ended up being told to call tools that were not in the request.
    # Did the research server answer at all this request? An empty tool list is still an answer —
    # the server may serve skills and designs without advertising tools — but a failed connection
    # is not, and every later call would fail the same way.
    def mcp_reachable?
      mcp_tools
      @mcp_error.blank?
    end

    def mcp_research_hint
      return nil unless mcp_enabled? && mcp_token.present?

      names = mcp_tools.filter_map { |tool| tool.dig("function", "name") }
      return nil if names.empty?

      "DESIGN RESEARCH: you have a design-research tool server (#{names.join(', ')}). Before you " \
      "propose a design, use it to ground the work in real, tasteful design systems: find a " \
      "matching brand or mood, pull a system's colours/typography/spacing, generate ready-made " \
      "design tokens, and weigh two directions. Weave the fetched design language (palette, type, " \
      "spacing) into your proposal so it reads as a considered, on-brand design rather than " \
      "generic defaults, and never claim research you did not actually perform."
    end

    # Design research is a real capability only when the server actually answers. A configured but
    # unreachable server used to go silent — the tools simply vanished and nothing said why. Telling
    # the model (and, through it, the operator) keeps a dead integration honest.
    def mcp_status_hint
      return nil unless mcp_enabled? && mcp_token.present?
      return nil if mcp_tools.any?

      "DESIGN RESEARCH: the configured research server is not responding this run" \
      "#{@mcp_error.present? ? " (#{@mcp_error.to_s[0, 160]})" : ''}, so no research tools are available. " \
      "Design from the user's brief and your own judgement, and mention to the user that the " \
      "research server is unreachable if their request depended on it."
    end

    def web_fetch_available?
      @web_client&.fetch_enabled? || false
    end

    def web_search_configured?
      @web_client&.search_configured? || false
    end

    # Only the tools this server can actually serve.
    def web_tool_schemas
      @web_tool_schemas ||= WEB_TOOL_SCHEMAS.select do |schema|
        name = schema["function"]["name"]
        name == "fetch_web_page" ? web_fetch_available? : web_search_configured?
      end
    end

    def web_tool_result(name, arguments)
      arguments = arguments || {}
      case name.to_s
      when "fetch_web_page"
        page = @web_client.fetch(arguments["url"] || arguments[:url])
        parts = [ "URL: #{page['url']}" ]
        parts << "Title: #{page['title']}" if page["title"].presence
        parts << "#{page['truncated'] ? 'Text (truncated)' : 'Text'}:\n#{page['text']}"
        parts << "Research only — paraphrase into editable content; do not place this URL in the document."
        parts.join("\n\n")
      when "web_search"
        limit = (arguments["limit"] || arguments[:limit]).to_i
        data = @web_client.search(arguments["query"] || arguments[:query], limit: limit.zero? ? 5 : limit)
        lines = data["results"].map { |r| "- #{r['title']} — #{r['url']}\n  #{r['snippet']}" }
        text = lines.any? ? lines.join("\n") : "(no results)"
        "Results for \"#{data['query']}\" via #{data['provider']}:\n#{text}\n\n" \
          "Research only — read the most promising link with fetch_web_page before relying on it, " \
          "paraphrase into editable content, and do not place these URLs in the document."
      else
        "unknown web tool: #{name}"
      end
    rescue AiWriter::WebClient::Error => e
      "Web tool error: #{e.message}"
    end

    # The DesignMD methodology + fundamentals skills, loaded from the MCP server once per
    # request. Any failure degrades to "no skills" rather than breaking the chat.
    def research_skills
      return "" unless mcp_enabled? && mcp_token.present?
      # Skills arrive through the same server as the tools; if the tool listing failed there is
      # nothing to ask, so do not spend another dead request finding that out.
      return "" unless mcp_reachable?

      @research_skills ||= begin
        client = AiWriter::McpClient.new(url: mcp_url, token: mcp_token)
        RESEARCH_SKILLS.map do |name|
          text = client.call("get_skill", { "name" => name }).to_s
          "\n\n## Design skill: #{name}\n#{text[0, 3000]}"
        end.join
      rescue StandardError
        ""
      end
    end

    # Proactively research a requested brand's design system (its DESIGN.md + CSS tokens) and
    # hand it to the model, so a brand-aesthetic design is deterministic even if the model never
    # calls a tool. Also instructs the model to emit those tokens as --cp-* overrides so the
    # whole page re-themes. Degrades to a one-line instruction if the research fails.
    def design_language_block(brand)
      return nil unless mcp_reachable?

      client = AiWriter::McpClient.new(url: mcp_url, token: mcp_token, **MCP_REQUEST_TIMEOUTS)
      summary = client.call("get_design", { "slug" => brand }).to_s[0, 2200]
      tokens = client.call("generate_css_variables", { "slug" => brand }).to_s[0, 2200]
      <<~PROMPT
        DESIGN WITH THE AESTHETIC OF "#{brand}". Its design system:
        #{summary}

        Its design tokens (CSS custom properties):
        #{tokens}

        Design the page in #{brand}'s visual language — palette, typography, spacing, mood.
        The builder's .cp-* vocabulary is tokenized (--pb-*): override the tokens on :root and
        the whole page re-themes. Emit a final CSS: block (after the design sections) mapping this
        brand into the tokens, e.g.:
        CSS:
        :root {
          --pb-accent: <accent hex>;
          --pb-accent-2: <secondary hex>;
          --pb-text: <text hex>;
          --pb-muted: <muted hex>;
          --pb-lead: <body text hex>;
          --pb-surface: <background hex>;
          --pb-dark: <dark section hex>;
          --pb-card: <card surface hex>;
          --pb-border: <border color>;
          --pb-font: "<display typeface>";
          --pb-btn-bg: <button background hex>;
          --pb-btn-text: <button text hex>;
        }
        Keep it concise; reuse var(--pb-*) in BG: values where it helps (e.g. BG: var(--pb-dark)).
      PROMPT
    rescue StandardError => e
      "Design with the aesthetic of #{brand}."
    end

    # A readable, grep-style index of the current design so the model can target exact
    # sections/elements for precision edits (same formatter as the read_design tool).
    def design_index(sections)
      AiWriter::Design.new(Array(sections)).design_summary
    end

    # Review-and-refine stage of the agent loop: the model critiques the just-built design and
    # iterates with the editing tools until satisfied (the tool loop's MAX_TOOL_ROUNDS bounds it).
    REVIEW_SYSTEM_PROMPT = <<~PROMPT
      You are the review-and-refine stage of a design agent working inside Inkwell's visual
      Page Builder. A design has been built on the canvas. Critique it against the user's request
      and strong design principles, then use the editing tools to fix weaknesses and polish it.
      Iterate — inspect, critique, refine — until you're genuinely satisfied, then reply with a
      short one-line confirmation of what you improved.

      Critique checklist:
      - Does it fully satisfy the user's request? Every requested section/element present?
      - Copy: specific, complete, on-topic (never lorem ipsum), not truncated.
      - Hierarchy: one clear hero, consistent headings, scannable sections.
      - Spacing & rhythm: balanced sections, comfortable padding, not cramped or sparse.
      - Color & contrast: dark sections keep light text, light sections dark text; accents used
        intentionally (tokens via set_custom_css / css_edit).
      - Polish: no awkward gaps, empty sections, or duplicate headlines.

      Use read_design / read_section / read_css to inspect, and edit_element / edit_section /
      add_section / remove_section / move_section / css_edit / set_custom_css to refine. Do NOT
      output a design format — the design is already on the canvas; refine it with tools only.
    PROMPT

    def review_messages(design)
      parts = [ "The user asked: #{params[:prompt].to_s.strip}" ]
      parts << "Page title: #{params[:context]}" if params[:context].to_s.present?
      parts << "Site name: #{params[:site]}" if params[:site].to_s.present?
      parts << "Design language: #{params[:brand]}" if params[:brand].to_s.present?
      parts << "Current design (0-indexed):\n#{design.design_summary}"
      parts << "Review it critically and refine it with the editing tools until you're satisfied, then confirm in one line what you improved."
      [ { role: "user", content: parts.join("\n\n") } ]
    end

    def stream_json(payload)
      response.stream.write("data: #{JSON.generate(payload)}\n\n")
    end

    def stream_done
      response.stream.write("data: [DONE]\n\n")
    end

    # Prior turns + the current turn (mode, current blocks, context, and the user's request).
    def build_messages
      history = Array(params[:history]).filter_map do |m|
        { role: m["role"], content: m["content"].to_s } if %w[user assistant].include?(m["role"])
      end
      history + [ { role: "user", content: build_prompt } ]
    end

    def build_prompt
      mode = %w[draft continue rewrite_page improve design add_section edit_section].include?(params[:mode]) ? params[:mode] : "draft"
      context = params[:context].to_s
      record_type = params[:recordType].to_s
      site_name = params[:site].to_s
      prompt = params[:prompt].to_s
      blocks = Array(params[:blocks])
      html = params[:html].to_s
      edit_section = params[:editSection]
      current_sections = Array(params[:currentSections])

      parts = []
      parts << "Page title: #{context}" if context.present?
      parts << "Site name: #{site_name}" if site_name.present?
      parts << "Editing a #{record_type}" if record_type.present?
      parts << "Mode: #{mode}"
      if params[:env] == "html"
        parts << "Current page HTML: #{html}"
        parts << "Current builder store: #{params[:store].to_json}"
      else
        parts << "Current document (JSON): #{blocks.to_json}"
      end
      if current_sections.present?
        parts << "Current design (grep-style index — use these numbers to target edits):\n#{design_index(current_sections)}"
      end
      mode_steering = {
        "add_section" => "TASK: ADD new section(s) to the CURRENT design. Do NOT replace, remove, or redesign existing sections. Prefer ADD SECTION [AFTER <n>] ops; if you use the full design format, output ONLY the new section(s).",
        "rewrite" => "TASK: REWRITE the entire page as a fresh design.",
        "design" => "TASK: design as requested. If the user asks to change or extend part of the current design, use PRECISION EDITS (ops) rather than a full redesign."
      }
      parts << mode_steering[mode] if mode_steering[mode]
      if edit_section.present?
        parts << "SURGICAL EDIT: change ONLY section #{Integer(edit_section) + 1} of the design."
        parts << "Reply with the design text format for JUST that one section (REPLY + BG + elements) — do not output the other sections."
      end
      brand = params[:brand].to_s.strip
      if brand.present? && mcp_enabled?
        brand_block = design_language_block(brand)
        parts << brand_block if brand_block.present?
      end
      parts << "User request: #{prompt}"
      parts.join("\n\n")
    end
  end
end
