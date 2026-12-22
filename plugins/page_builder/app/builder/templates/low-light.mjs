import { F, H, P, B, L, col, row, grid, shell, cover, onLoad, onEnter } from "./dsl.mjs";

const LILAC = "#DCCDF3", PLUM = "#2B1238", AMBER = "#B9540F", GLOW = "#FFB45E", MIST = "#F3ECFB";
const DISPLAY = "Unbounded";
const display = (size, extra = {}) => ({ "font-family": DISPLAY, "font-size": `${size}px`, "font-weight": "300", "line-height": "1.08", "letter-spacing": "-0.05em", ...extra });

const design = {
  colors: { background: MIST, surface: "#FFFFFF", text: PLUM, muted: "#6B5478", accent: AMBER, accentContrast: "#FFFFFF", border: "#CDBBE6" },
  spacing: { pageGutter: 0, sectionGap: 0 },
  typography: { fontFamily: "Figtree", headingFamily: DISPLAY },
};

// Stand-in product, drawn from frames. Swap it for a cut-out product photo.
const bottle = (scale = 1, o = {}) => {
  const s = (n) => `${Math.round(n * scale * 10) / 10}px`;
  return F("Bottle", { position: "relative", width: s(230), height: s(520), "flex-shrink": "0" }, [
    F("Ground shadow", { position: "absolute", left: s(-10), right: s(-60), bottom: s(-14), height: s(44), background: "rgba(66,20,40,.5)", "border-radius": "50%", filter: { blur: Math.round(20 * scale) } }),
    F("Dropper bulb", { position: "absolute", top: "0px", left: s(82), width: s(66), height: s(96), background: "linear-gradient(90deg, #140a18, #54405f 32%, #21112a 70%, #0d0610)", "border-radius": `${s(33)} ${s(33)} ${s(10)} ${s(10)}` }),
    F("Collar", { position: "absolute", top: s(88), left: s(66), width: s(98), height: s(62), background: "repeating-linear-gradient(90deg, #1b0d22 0px, #46324f 3px, #1b0d22 6px)", "border-radius": s(7) }),
    F("Shoulder", { position: "absolute", top: s(146), left: s(76), width: s(78), height: s(34), background: "linear-gradient(90deg, #6d2a04, #e58a34 35%, #8f3c08)" }),
    F("Glass", { position: "absolute", top: s(166), left: "0px", right: "0px", bottom: "0px", overflow: "hidden", "border-radius": `${s(74)} ${s(74)} ${s(26)} ${s(26)}`, background: "linear-gradient(90deg, #5b2103 0%, #b5560f 14%, #f0a04a 30%, #c9681a 55%, #8a3a08 82%, #4d1b02 100%)", "box-shadow": "inset 0px -30px 50px rgba(60,16,0,.45)" }, [
      F("Highlight", { position: "absolute", top: s(36), bottom: s(26), left: s(22), width: s(13), background: "linear-gradient(180deg, rgba(255,255,255,.85), rgba(255,255,255,.12))", "border-radius": s(10), filter: { blur: Math.max(1, Math.round(2 * scale)) } }),
      F("Label", { position: "absolute", top: s(104), left: s(26), right: s(26), height: s(180), background: "#F7F0FD", color: PLUM, "border-radius": s(4), padding: `${s(20)} ${s(16)} ${s(16)} ${s(16)}`, ...col(), "justify-content": "space-between" }, [
        H("Low\nLight", "div", { "font-family": DISPLAY, "font-size": s(31), "font-weight": "400", "line-height": "1", "letter-spacing": "-0.05em", "white-space": "pre-line" }),
        P("Evening face oil\n30 ml", { "font-size": s(13), "line-height": "1.35", "white-space": "pre-line", "font-weight": "500" }),
      ]),
    ]),
  ], o);
};

const layer = (name, percent, body, color, text, height, i) => F(name, { ...grid("150px 1fr 1.4fr", 28), "align-items": "center", background: color, color: text, "min-height": `${height}px`, padding: "18px 36px 18px 36px" }, [
  P(`${percent}%`, { "font-family": DISPLAY, "font-size": percent > 20 ? "44px" : "24px", "font-weight": "300", "letter-spacing": "-0.05em", "line-height": "1" }, { m: { "font-size": percent > 20 ? "30px" : "22px" } }),
  H(name, "h3", { "font-family": "Figtree", "font-size": "21px", "font-weight": "700", "line-height": "1.2", "letter-spacing": "-0.01em" }),
  P(body, { "font-size": "17px", "line-height": "1.5" }, { m: { "grid-column": "1 / -1", "font-size": "16px" } }),
], { m: { "grid-template-columns": "76px 1fr", "align-content": "center", gap: "8px 16px", padding: "18px 22px 18px 22px" }, motion: onEnter(i * 80, "translateY(-24px)") });

const step = (title, body) => F(title, { ...col(12) }, [
  H(title, "h3", { "font-family": DISPLAY, "font-size": "24px", "font-weight": "400", "letter-spacing": "-0.04em", "line-height": "1.15" }),
  P(body, { "font-size": "17px", "line-height": "1.6", color: "#573E66" }),
]);

const offer = (title, detail, price, note, cta, dark, count) => F(title, { ...col(0), position: "relative", overflow: "hidden", background: dark ? PLUM : "#ffffff", color: dark ? "#ffffff" : PLUM, "border-radius": "28px", padding: "36px 36px 36px 36px", "min-height": "440px", "justify-content": "space-between" }, [
  F("Offer copy", { ...col(10), "max-width": "250px", position: "relative", "z-index": "1" }, [
    H(title, "h3", { "font-family": DISPLAY, "font-size": "28px", "font-weight": "400", "letter-spacing": "-0.045em", "line-height": "1.1" }),
    P(detail, { "font-size": "17px", "line-height": "1.5", opacity: "0.82" }),
  ]),
  F("Bottles", { position: "absolute", right: count > 1 ? "34px" : "54px", top: "46px", ...row(6) }, Array.from({ length: count }, () => bottle(0.5)), { m: { right: count > 1 ? "8px" : "24px", top: "130px", zoom: "0.68" } }),
  F("Offer price", { ...col(18), "align-items": "flex-start", position: "relative", "z-index": "1" }, [
    F("Price", { ...col(4) }, [
      P(price, { "font-family": DISPLAY, "font-size": "48px", "font-weight": "300", "letter-spacing": "-0.06em", "line-height": "1" }),
      P(note, { "font-size": "15px", opacity: "0.82" }),
    ]),
    B(cta, "#next", { padding: "16px 26px 16px 26px", "font-size": "16px", "font-weight": "700", "border-radius": "99px", background: dark ? GLOW : PLUM, color: dark ? PLUM : "#ffffff" }),
  ]),
], { m: { "min-height": "420px", padding: "28px 26px 28px 26px" } });

export const lowLight = {
  key: "low-light", design,
  children: () => [
    F("Hero", { position: "relative", overflow: "hidden", "min-height": "880px", color: PLUM, background: LILAC, ...col() }, [
      F("Navigation", { ...shell(1320), ...row(24), "justify-content": "space-between", "padding-top": "26px", position: "relative", "z-index": "3" }, [
        H("Field & Dusk", "div", { "font-family": DISPLAY, "font-size": "18px", "font-weight": "500", "letter-spacing": "-0.05em" }),
        F("Links", { ...row(28) }, [["Ingredients", "#ingredients"], ["How to use", "#use"], ["Questions", "#questions"]].map(([t, u]) => L(t, u, { "font-size": "16px", "font-weight": "500" })), { m: { display: "none" } }),
        B("Buy, $38", "#buy", { padding: "13px 22px 13px 22px", "font-size": "15px", "font-weight": "700", "border-radius": "99px", background: PLUM, color: "#ffffff" }),
      ]),
      H("Low Light", "h1", { "font-family": DISPLAY, "font-weight": "300", "font-size": "15vw", "line-height": "0.9", "letter-spacing": "-0.08em", "word-spacing": "0.62em", "white-space": "nowrap", "text-align": "center", width: "100%", position: "absolute", top: "150px", left: "0px", "z-index": "1", color: PLUM }, { m: { "font-size": "17.4vw", top: "104px", "word-spacing": "0px" }, motion: onLoad(0, "translateY(60px)", 1400) }),
      F("Product stage", { position: "absolute", top: "118px", left: "0px", right: "0px", display: "grid", "place-items": "center", "z-index": "2" }, [
        bottle(1.24, { m: { zoom: "0.62" }, motion: onLoad(200, "translateY(120px)", 1500) }),
      ], { m: { top: "172px" } }),
      F("Hero foot", { ...shell(1320), ...grid("1fr 1fr", 340), "align-items": "end", "margin-top": "auto", "padding-bottom": "44px", position: "relative", "z-index": "3" }, [
        P("A slow evening oil for skin that has had a long day. Six ingredients, pressed on for a minute, done.", { "font-size": "21px", "line-height": "1.45", "max-width": "380px", "font-weight": "500" }, { m: { "font-size": "18px" }, motion: onLoad(500) }),
        F("Buy box", { ...col(16), "align-items": "flex-start", "justify-self": "end", "max-width": "330px" }, [
          P("30 ml, about ten weeks of evenings. Free returns, even if it’s open.", { "font-size": "17px", "line-height": "1.5" }),
          B("Get a bottle for $38", "#buy", { padding: "19px 30px 19px 30px", "font-size": "17px", "font-weight": "700", "border-radius": "99px", background: PLUM, color: "#ffffff" }),
        ], { m: { "justify-self": "start" }, motion: onLoad(600) }),
      ], { m: { "grid-template-columns": "1fr", gap: "20px", "padding-bottom": "36px" }, t: { gap: "200px" } }),
    ], { shaderFill: { enabled: true, preset: "blobs", colorA: "#C9B4EC", colorB: "#EBDDFB", colorC: "#FFC58A", speed: 0.25, intensity: 0.6, scale: 0.9, grain: 0.04 }, m: { "min-height": "880px" } }),
    F("Promise", { background: MIST, color: PLUM, padding: "150px 0px 150px 0px" }, [
      F("Promise inner", { ...shell(1040) }, [
        H("Most night routines ask for twenty minutes. This one asks for *sixty seconds* and a dark room.", "h2", { ...display(54), "text-wrap": "pretty", "em-font-style": "normal", "em-color": AMBER }, { m: { "font-size": "31px" }, textReveal: "words" }),
      ]),
    ], { m: { padding: "88px 0px 88px 0px" } }),
    F("Ingredients", { background: MIST, color: PLUM, padding: "0px 0px 140px 0px" }, [
      F("Ingredients inner", { ...shell(1200), ...col(44) }, [
        F("Ingredients intro", { ...grid("1fr 1fr", 48), "align-items": "end" }, [
          H("What’s in it, in the amounts it’s in", "h2", { ...display(44) }, { m: { "font-size": "30px" } }),
          P("Each band is as deep as its share of the bottle. Nothing is hidden behind the word “blend”.", { "font-size": "18px", "line-height": "1.6", "max-width": "420px", color: "#573E66" }),
        ], { m: { "grid-template-columns": "1fr", gap: "16px" } }),
        F("Layers", { ...col(0), "border-radius": "28px", overflow: "hidden" }, [
          layer("Squalane", 58, "From olives. Light, quiet, and close to what your skin already makes.", "#F6C68C", PLUM, 270, 0),
          layer("Jojoba", 22, "Softens without sitting on the surface.", "#E59A4B", PLUM, 130, 1),
          layer("Rosehip", 11, "Cold pressed, for tone and texture.", "#B9540F", "#ffffff", 88, 2),
          layer("Vitamin E", 5, "Keeps the oils fresh to the last drop.", "#7C3307", "#ffffff", 72, 3),
          layer("Blue tansy and chamomile", 4, "For calm, and for the smell of late summer.", PLUM, "#ffffff", 72, 4),
        ]),
      ]),
    ], { cssId: "ingredients", m: { "padding-bottom": "80px" } }),
    F("How to use", { background: LILAC, color: PLUM, padding: "120px 0px 120px 0px" }, [
      F("Use inner", { ...shell(1200), ...grid("1fr 1.7fr", 72) }, [
        H("One minute, start to finish", "h2", { ...display(44) }, { m: { "font-size": "30px" } }),
        F("Steps", { ...grid("1fr 1fr 1fr", 32) }, [
          step("Warm", "Three drops in your palms. Rub until they’re the same temperature as you."),
          step("Press", "Hold your hands against your face. Cheeks, forehead, neck. No rubbing."),
          step("Dim", "Turn the big light off. It works better when you’ve stopped looking."),
        ], { m: { "grid-template-columns": "1fr" } }),
      ], { m: { "grid-template-columns": "1fr", gap: "36px" } }),
    ], { cssId: "use", m: { padding: "80px 0px 80px 0px" } }),
    F("Buy", { background: MIST, color: PLUM, padding: "140px 0px 120px 0px" }, [
      F("Buy inner", { ...shell(1200), ...col(44) }, [
        H("Take one home", "h2", { ...display(60), "text-align": "center" }, { m: { "font-size": "36px" } }),
        F("Offers", { ...grid("1fr 1fr", 20) }, [
          offer("One bottle", "Ten weeks of evenings.", "$38", "30 ml, delivery included", "Add one", false, 1),
          offer("A pair", "One for you, one for a friend.", "$68", "2 × 30 ml, you save $8", "Add the pair", true, 2),
        ], { m: { "grid-template-columns": "1fr" }, motion: onEnter(0) }),
        P("Use it for 30 days. If it isn’t for you, send it back in any condition and we’ll refund you in full.", { "font-size": "18px", "line-height": "1.55", "text-align": "center", "max-width": "520px", margin: "0px auto 0px auto" }),
      ]),
    ], { cssId: "buy", m: { padding: "88px 0px 72px 0px" } }),
    F("Questions", { background: MIST, color: PLUM, padding: "0px 0px 130px 0px" }, [
      F("Questions inner", { ...shell(1200), ...grid("1fr 1.7fr", 72) }, [
        H("Before you buy", "h2", { ...display(44) }, { m: { "font-size": "30px" } }),
        { type: "timeline-accordion", settings: { behavior: "single", defaultOpen: 0, cssClasses: "ink-arch-faq-list", items: [
          { eyebrow: "", title: "Will it make my skin greasy?", content: "No. Squalane sinks in within a minute or two. If you can still feel it after that, use two drops instead of three." },
          { eyebrow: "", title: "Can I use it with retinol?", content: "Yes. Put retinol on first, wait ten minutes, then press the oil over the top." },
          { eyebrow: "", title: "When will it arrive?", content: "We post every weekday. Most orders arrive in two to four days, and you’ll get a tracking link." },
          { eyebrow: "", title: "Is the bottle recyclable?", content: "The glass is. Rinse it, take off the dropper, and put it in with your other glass." },
        ] }, styles: { desktop: { base: {} } } },
      ], { m: { "grid-template-columns": "1fr", gap: "28px" } }),
    ], { cssId: "questions", m: { "padding-bottom": "80px" } }),
    F("Close", { position: "relative", overflow: "hidden", background: PLUM, color: "#ffffff", padding: "120px 0px 36px 0px" }, [
      F("Close inner", { ...shell(1200), ...col(32), "align-items": "center", "text-align": "center", position: "relative", "z-index": "1" }, [
        H("Lights down.", "h2", { ...display(112), "letter-spacing": "-0.075em" }, { m: { "font-size": "46px" }, textReveal: "words" }),
        B("Get a bottle for $38", "#buy", { padding: "19px 30px 19px 30px", "font-size": "17px", "font-weight": "700", "border-radius": "99px", background: GLOW, color: PLUM }),
        F("Footer", { ...row(24), width: "100%", "justify-content": "space-between", "margin-top": "88px", "font-size": "15px", opacity: "0.85" }, [
          P("Field & Dusk", { "font-size": "15px" }), P("hello@example.com", { "font-size": "15px" }),
        ]),
      ]),
    ], { shaderFill: { enabled: true, preset: "blobs", colorA: "#22092E", colorB: "#4A1D3F", colorC: "#B9540F", speed: 0.2, intensity: 0.5, scale: 0.8, grain: 0.05 }, m: { padding: "88px 0px 28px 0px" } }),
  ],
};

const mark = () => F("Top line", { ...shell(1200), "padding-top": "28px" }, [H("Field & Dusk", "div", { "font-family": DISPLAY, "font-size": "18px", "font-weight": "500", "letter-spacing": "-0.05em" })]);
const money = (label, value, strong) => F(label, { ...row(16), "justify-content": "space-between", padding: "16px 0px 16px 0px", "border-top": "1px solid #CDBBE6" }, [
  P(label, { "font-size": "17px", "font-weight": strong ? "700" : "500" }),
  P(value, { "font-size": strong ? "24px" : "17px", "font-weight": strong ? "700" : "500", "font-variant-numeric": "tabular-nums" }),
]);

export const lowLightCheckout = {
  key: "low-light-checkout", design,
  children: () => [
    F("Order", { background: LILAC, color: PLUM, "min-height": "100vh", "padding-bottom": "96px" }, [
      mark(),
      F("Order body", { ...shell(1200), ...grid("1fr 1fr", 72), "align-items": "center", "padding-top": "56px" }, [
        F("Bottle stage", { display: "grid", "place-items": "center", padding: "20px 0px 30px 0px" }, [bottle(1.05, { m: { zoom: "0.5" }, motion: onLoad(0, "translateY(50px)", 1200) })]),
        F("Your order", { ...col(22), background: "#ffffff", "border-radius": "28px", padding: "44px 44px 44px 44px" }, [
          H("Your order", "h1", display(44), { m: { "font-size": "34px" } }),
          F("Lines", { ...col(0) }, [money("Low Light, 30 ml", "$38"), money("Delivery", "Free"), money("Total", "$38", true)]),
          B("Pay $38", "#", { width: "100%", "justify-content": "center", "text-align": "center", padding: "20px 30px 20px 30px", "font-size": "18px", "font-weight": "700", "border-radius": "99px", background: PLUM, color: "#ffffff" }, { label: "Payment link" }),
          P("You’ll pay on our secure payment page. Send it back within 30 days for a full refund.", { "font-size": "15px", "line-height": "1.5", color: "#573E66" }),
        ], { m: { padding: "30px 24px 30px 24px" }, motion: onLoad(120) }),
      ], { m: { "grid-template-columns": "1fr", gap: "8px", "padding-top": "20px" } }),
    ], { shaderFill: { enabled: true, preset: "blobs", colorA: "#C9B4EC", colorB: "#EBDDFB", colorC: "#FFC58A", speed: 0.25, intensity: 0.6, scale: 0.9, grain: 0.04 } }),
  ],
};

export const lowLightThanks = {
  key: "low-light-thanks", design,
  children: () => [
    F("Thank you", { position: "relative", overflow: "hidden", background: PLUM, color: "#ffffff", "min-height": "780px" }, [
      mark(),
      F("Thank you body", { ...shell(1200), ...grid("1.3fr 1fr", 48), "align-items": "center", "padding-top": "48px", "padding-bottom": "88px" }, [
        F("Copy", { ...col(26), "align-items": "flex-start" }, [
          H("Thank you. Sleep well.", "h1", display(84), { m: { "font-size": "44px" }, motion: onLoad(0) }),
          P("Your order is in. We’ll email a receipt now and a tracking link when it leaves us, usually the next weekday.", { "font-size": "20px", "line-height": "1.55", "max-width": "460px" }, { motion: onLoad(120) }),
          P("Question about your order? Write to hello@example.com.", { "font-size": "17px", "line-height": "1.5", color: "#DCCDF3" }, { motion: onLoad(200) }),
        ]),
        F("Bottle stage", { display: "grid", "place-items": "center" }, [bottle(1.05, { m: { zoom: "0.62" }, motion: onLoad(150, "translateY(90px)", 1500) })]),
      ], { m: { "grid-template-columns": "1fr", "padding-top": "36px" } }),
    ], { shaderFill: { enabled: true, preset: "blobs", colorA: "#22092E", colorB: "#4A1D3F", colorC: "#B9540F", speed: 0.2, intensity: 0.5, scale: 0.8, grain: 0.05 } }),
    F("While you wait", { background: MIST, color: PLUM, padding: "104px 0px 112px 0px" }, [
      F("Wait inner", { ...shell(1200), ...grid("1fr 1.7fr", 72) }, [
        H("While you wait for the post", "h2", { ...display(40) }, { m: { "font-size": "30px" } }),
        F("Steps", { ...grid("1fr 1fr", 32) }, [
          step("Clear a spot", "Somewhere cool, out of the sun. A bedside table is ideal."),
          step("Try it on your wrist", "When it arrives, put one drop on your wrist and give it a day before your face."),
        ], { m: { "grid-template-columns": "1fr" } }),
      ], { m: { "grid-template-columns": "1fr", gap: "32px" } }),
    ], { m: { padding: "72px 0px 72px 0px" } }),
  ],
};
