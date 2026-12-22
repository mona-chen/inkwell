# Helpers for rendering a record's block content on the front end. The Page Builder's
# {{ blocks }} token uses the same BlockRenderer path through PageBuilder::ContentRenderer so a
# builder-built layout can embed the record's standard block-editor content at any point.
module BlocksHelper
  # Render every non-builder block of a record via BlockRenderer. The page_builder block is
  # excluded: it stores the builder's own HTML/tokens, and rendering it here would recurse.
  def render_block_content(record)
    blocks = Array(record&.content_blocks).reject { |b| b["type"] == "page_builder" }
    return "" if blocks.empty?

    BlockRenderer.render(blocks, self)
  end
end
