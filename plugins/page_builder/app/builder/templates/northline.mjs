import { F, H, P, B, L, col, row, grid, shell, cover, onLoad, onEnter, signUp } from "./dsl.mjs";

const STONE = "#D3DEE3", DEEP = "#17120E", BRONZE = "#8A4B1F", SAND = "#F0C795", FROST = "#EDF2F4";
const DISPLAY = "Instrument Serif";
const display = (size, extra = {}) => ({ "font-family": DISPLAY, "font-size": `${size}px`, "font-weight": "400", "line-height": "0.98", "letter-spacing": "-0.025em", ...extra });
const SILK = { enabled: true, animate: true, preset: "silk", colorA: "#14110E", colorB: "#5B3A25", colorC: "#E9BF8E", speed: 0.3, scale: 1.15, grain: 0.06, intensity: 0.85, interactive: 0.35 };
const LOOK = { fieldColor: "#ffffff", fieldTextColor: DEEP, fieldBorderColor: "#ffffff", buttonColor: SAND, buttonTextColor: DEEP, fieldRadius: 8 };

const problem = (said, answer, i) => F(said, { ...grid("1.35fr 1fr", 56), "align-items": "baseline", padding: "34px 0px 34px 0px", "border-top": `1px solid ${DEEP}` }, [
  H(`“${said}”`, "h3", display(44, { "line-height": "1.05" }), { m: { "font-size": "32px" } }),
  P(answer, { "font-size": "18px", "line-height": "1.55" }),
], { m: { "grid-template-columns": "1fr", gap: "12px", padding: "26px 0px 26px 0px" }, motion: onEnter(i * 60) });

// Twelve weeks, drawn to scale.
const phase = (name, from, to, body, color, text, i) => F(name, { "grid-column": `${from} / ${to + 1}`, "grid-row": String(i + 1), background: color, color: text, "border-radius": "8px", padding: "22px 24px 24px 24px", "min-height": "148px", ...col(8) }, [
  H(name, "h3", display(32, { "line-height": "1" })),
  P(body, { "font-size": "16px", "line-height": "1.45" }),
  P(from === to ? `Week ${from}` : `Weeks ${from} to ${to}`, { "font-size": "15px", "font-weight": "600", "margin-top": "auto" }),
], { m: { "grid-column": "1 / -1", "min-height": "0px" }, motion: onEnter(i * 110, "translateX(-60px)", 1000) });

const price = (title, amount, body, points) => F(title, { ...col(22), "border-top": `1px solid ${DEEP}`, "padding-top": "28px" }, [
  F("Price line", { ...row(20), "justify-content": "space-between", "align-items": "baseline" }, [H(title, "h3", display(40)), P(amount, { "font-size": "20px", "font-weight": "600", "white-space": "nowrap" })], { m: { "flex-direction": "column", "align-items": "flex-start", gap: "6px" } }),
  P(body, { "font-size": "18px", "line-height": "1.55", "max-width": "440px" }),
  F("Included", { ...col(10) }, points.map((point) => P(point, { "font-size": "17px", "line-height": "1.45", "font-weight": "500" }))),
]);

export const northline = {
  key: "northline",
  design: {
    colors: { background: STONE, surface: FROST, text: DEEP, muted: "#4B4A48", accent: BRONZE, accentContrast: "#FFFFFF", border: "#A9B8BF" },
    spacing: { pageGutter: 0, sectionGap: 0 },
    typography: { fontFamily: "Instrument Sans", headingFamily: DISPLAY },
  },
  children: ({ form }) => [
    F("Hero", { background: DEEP, color: "#ffffff", "min-height": "900px", ...col(), position: "relative", overflow: "hidden" }, [
      F("Shade", { ...cover, top: "25%", background: "linear-gradient(180deg, rgba(23,18,14,0), rgba(23,18,14,.62) 55%, rgba(23,18,14,.82))" }),
      F("Navigation", { ...shell(1320), ...row(24), "justify-content": "space-between", "padding-top": "28px", position: "relative", "z-index": "1" }, [
        H("Northline", "div", display(30)),
        F("Links", { ...row(30) }, [["How it works", "#weeks"], ["Prices", "#prices"], ["Book a call", "#call"]].map(([text, url]) => L(text, url, { "font-size": "16px", "font-weight": "500" })), { m: { display: "none" } }),
      ]),
      F("Hero copy", { ...shell(1320), ...grid("1.6fr 1fr", 48), "align-items": "end", "margin-top": "auto", "padding-bottom": "56px", position: "relative", "z-index": "1" }, [
        H("Decide less. Finish more.", "h1", display(148, { "line-height": "0.9", "letter-spacing": "-0.035em" }), { m: { "font-size": "76px" }, t: { "font-size": "104px" }, motion: onLoad(0, "translateY(50px)", 1200) }),
        F("Hero side", { ...col(24), "align-items": "flex-start" }, [
          P("Northline works beside founders whose company has outgrown the way they run it. Twelve weeks, one plan, and a team that can carry on without us.", { "font-size": "20px", "line-height": "1.5" }, { m: { "font-size": "18px" } }),
          B("Book a 30-minute call", "#call", { padding: "18px 28px 18px 28px", "font-size": "17px", "font-weight": "600", "border-radius": "8px", background: SAND, color: DEEP }),
        ], { motion: onLoad(160) }),
      ], { m: { "grid-template-columns": "1fr", gap: "28px", "padding-bottom": "40px" } }),
    ], { shaderFill: SILK, m: { "min-height": "800px" } }),
    F("What people tell us", { background: STONE, color: DEEP, padding: "128px 0px 128px 0px" }, [
      F("Problems inner", { ...shell(1200), ...col(0) }, [
        P("What people tell us on the first call, and what we do about it.", { "font-size": "20px", "line-height": "1.45", "font-weight": "500", "margin-bottom": "44px", "max-width": "420px" }),
        problem("Everything is a priority", "We get every open project on one wall, then help you close half of it. Kindly, and in the first two weeks.", 0),
        problem("It all still goes through me", "We work out which decisions are really yours, and hand the rest to people by name, with limits they can act within.", 1),
        problem("We’re busy, but the money isn’t moving", "We price each product and customer honestly. Something is usually losing money politely.", 2),
      ]),
    ], { m: { padding: "80px 0px 80px 0px" } }),
    F("Twelve weeks", { background: FROST, color: DEEP, padding: "128px 0px 128px 0px" }, [
      F("Weeks inner", { ...shell(1200), ...col(52) }, [
        H("Twelve weeks, to scale", "h2", display(84), { m: { "font-size": "50px" }, textReveal: "words" }),
        F("Weeks", { ...grid("repeat(12, minmax(0, 1fr))", 8) }, [
          phase("Listen", 1, 3, "We talk to ten people and read the numbers.", STONE, DEEP, 0),
          phase("Decide", 3, 5, "Three priorities. Everything else waits.", SAND, DEEP, 1),
          phase("Do", 5, 11, "We sit with your team every week while the work happens, and fix the plan when it meets real life.", BRONZE, "#ffffff", 2),
          phase("Leave", 10, 12, "You run the last meetings. We take notes.", DEEP, "#ffffff", 3),
        ]),
      ]),
    ], { cssId: "weeks", m: { padding: "80px 0px 80px 0px" } }),
    F("Prices", { background: STONE, color: DEEP, padding: "128px 0px 136px 0px" }, [
      F("Prices inner", { ...shell(1200), ...col(60) }, [
        H("Two ways to work with us", "h2", display(84), { m: { "font-size": "50px" } }),
        F("Options", { ...grid("1fr 1fr", 56) }, [
          price("The twelve weeks", "from $24,000", "For teams of 10 to 80 that need the whole thing sorted.", ["A partner with you two days a week", "One plan on one page, reviewed weekly", "A check-in three months after we leave"]),
          price("A clear day", "$2,800", "For one knotty decision. You, two of your people, and us.", ["A call beforehand to find the real question", "Six hours in a room, phones away", "The decision written up by the next morning"]),
        ], { m: { "grid-template-columns": "1fr" } }),
      ]),
    ], { cssId: "prices", m: { padding: "80px 0px 88px 0px" } }),
    F("Book a call", { background: DEEP, color: "#ffffff", padding: "136px 0px 40px 0px", overflow: "hidden" }, [
      F("Call inner", { ...shell(1200), ...grid("1.25fr 1fr", 72), "align-items": "start" }, [
        F("Call copy", { ...col(24) }, [
          H("Tell us what’s stuck", "h2", display(104, { "line-height": "0.92" }), { m: { "font-size": "58px" }, textReveal: "words" }),
          P("We’ll reply within a day with a time for a call. If we’re not the right people, we’ll say so and suggest someone who is.", { "font-size": "19px", "line-height": "1.55", "max-width": "440px" }),
        ]),
        F("Call form", { ...col(14), "padding-top": "12px" }, [signUp({ form, look: LOOK, text: "Email us" })]),
      ], { m: { "grid-template-columns": "1fr", gap: "36px" } }),
      F("Footer", { ...shell(1200), ...row(24), "justify-content": "space-between", "margin-top": "120px" }, [
        P("Northline, Leeds", { "font-size": "15px" }), P("hello@example.com", { "font-size": "15px" }),
      ], { m: { "margin-top": "64px" } }),
    ], { cssId: "call", shaderFill: { ...SILK, colorC: "#A8703F", intensity: 0.6 }, m: { padding: "88px 0px 32px 0px" } }),
  ],
};
