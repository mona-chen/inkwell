import { F, H, P, B, col, row, grid, shell, cover, onLoad, onEnter, signUp } from "./dsl.mjs";

const YELLOW = "#FFC629", INK = "#15130C", COBALT = "#2138D9", PALE = "#FFF1C4", PAPER = "#FFFDF6";
const DISPLAY = "Bricolage Grotesque";
const display = (size, extra = {}) => ({ "font-family": DISPLAY, "font-size": `${size}px`, "font-weight": "800", "line-height": "0.95", "letter-spacing": "-0.045em", ...extra });
const LOOK = { fieldColor: "#ffffff", fieldTextColor: INK, fieldBorderColor: INK, buttonColor: INK, buttonTextColor: "#ffffff", fieldRadius: 12 };

const design = {
  colors: { background: YELLOW, surface: PAPER, text: INK, muted: "#5A4F2A", accent: COBALT, accentContrast: "#FFFFFF", border: "#E0A800" },
  spacing: { pageGutter: 0, sectionGap: 0 },
  typography: { fontFamily: "Hanken Grotesk", headingFamily: DISPLAY },
};

// The guide itself: a cover, a spine and a block of page edges.
const book = (scale = 1, o = {}) => {
  const s = (n) => `${Math.round(n * scale)}px`;
  return F("Book", { position: "relative", width: s(400), height: s(530), transform: "rotate(5deg)", "flex-shrink": "0" }, [
    F("Shadow", { position: "absolute", left: s(30), right: s(-24), top: s(40), bottom: s(-26), background: "rgba(94,62,0,.38)", filter: { blur: Math.round(26 * scale) }, "border-radius": s(20) }),
    F("Pages", { position: "absolute", top: s(8), bottom: s(8), left: s(12), right: s(-12), background: "repeating-linear-gradient(90deg, #fffdf6 0px, #fffdf6 2px, #e9dfc2 3px)", "border-radius": `0px ${s(8)} ${s(8)} 0px` }),
    F("Cover", { ...cover, overflow: "hidden", background: COBALT, color: "#ffffff", "border-radius": `${s(5)} ${s(12)} ${s(12)} ${s(5)}`, ...col(), "justify-content": "space-between", padding: `${s(30)} ${s(28)} ${s(28)} ${s(44)}` }, [
      F("Spine", { position: "absolute", top: "0px", bottom: "0px", left: "0px", width: s(20), background: "linear-gradient(90deg, rgba(0,0,0,.28), rgba(0,0,0,.05) 70%, rgba(255,255,255,.18))" }),
      P("A guide for new businesses", { "font-size": s(17), "line-height": "1.3", "font-weight": "600", "max-width": s(150) }),
      H("100", "div", { ...display(1), "font-size": s(222), "line-height": "0.8", "letter-spacing": "-0.075em", color: YELLOW, "margin-left": s(-10), "white-space": "nowrap" }),
      H("Your first hundred customers", "div", { "font-family": DISPLAY, "font-size": s(31), "line-height": "1.02", "font-weight": "700", "letter-spacing": "-0.03em" }),
    ]),
  ], o);
};

const brand = (right) => F("Top line", { ...shell(), ...row(24), "justify-content": "space-between", "padding-top": "28px" }, [
  H("Maple & Finch", "div", { "font-family": DISPLAY, "font-size": "22px", "font-weight": "800", "letter-spacing": "-0.03em" }),
  right,
]);

const chapter = (page, title, body, i) => F(title, { ...grid("88px 1fr 1.1fr", 32), "align-items": "baseline", padding: "26px 0px 26px 0px", "border-top": "1px solid rgba(255,255,255,.32)" }, [
  P(`p. ${page}`, { "font-size": "17px", "font-weight": "600", color: YELLOW, "font-variant-numeric": "tabular-nums" }),
  H(title, "h3", { "font-family": DISPLAY, "font-size": "31px", "line-height": "1.08", "font-weight": "700", "letter-spacing": "-0.03em" }, { m: { "font-size": "26px" } }),
  P(body, { "font-size": "17px", "line-height": "1.55", color: "rgba(255,255,255,.84)", "max-width": "440px" }),
], { m: { "grid-template-columns": "1fr", gap: "8px" }, motion: onEnter(i * 60) });

const paper = (label, children, extra = {}, o = {}) => F(label, { ...col(18), background: PAPER, color: INK, padding: "52px 48px 44px 48px", "min-height": "560px", ...extra }, children, { m: { padding: "36px 26px 32px 26px", "min-height": "0px" }, ...o });
const line = (n) => F(`Line ${n}`, { ...row(16), padding: "13px 0px 13px 0px", "border-bottom": "1.5px solid #D9CFB0" }, [
  P(String(n), { width: "20px", "font-size": "15px", "font-weight": "700", color: COBALT, "font-variant-numeric": "tabular-nums" }),
  P(n === 1 ? "Ada, runs the bakery on Pine Street" : n === 2 ? "Tom’s cousin, planning a wedding" : " ", { "font-size": "17px", "line-height": "1.2", "font-style": "italic", color: "#6A6148" }),
]);

export const guide = {
  key: "guide", design,
  children: ({ form }) => [
    F("Hero", { background: YELLOW, color: INK, overflow: "hidden", position: "relative" }, [
      brand(P("Free, 24 pages, PDF", { "font-size": "16px", "font-weight": "600" })),
      F("Hero body", { ...shell(), ...grid("1.12fr 1fr", 48), "align-items": "center", "padding-top": "52px", "padding-bottom": "104px" }, [
        F("Copy", { ...col(26) }, [
          H("Find your first hundred customers", "h1", display(94), { m: { "font-size": "56px" }, t: { "font-size": "68px" }, motion: onLoad(0) }),
          P("A short, practical guide for people who have just opened. No ad budget needed: just your phone, a notebook and one hour a day.", { "font-size": "20px", "line-height": "1.5", "max-width": "500px" }, { m: { "font-size": "18px" }, motion: onLoad(100) }),
          F("Sign up", { ...col(12), width: "100%", "max-width": "440px" }, [
            signUp({ form, look: LOOK, text: "Email me the guide" }),
            P("We’ll email it straight away. Unsubscribe whenever you like.", { "font-size": "14px", "line-height": "1.4", color: "#4A3D10" }),
          ], { cssId: "get", motion: onLoad(200) }),
        ]),
        F("Book stage", { display: "grid", "place-items": "center", padding: "20px 0px 30px 0px" }, [
          book(1, { m: { zoom: "0.72" }, t: { zoom: "0.8" }, motion: { ...onLoad(180, "translateY(70px) rotate(-7deg)", 1300), keyframes: [{ offset: 0, opacity: 0, transform: "translateY(70px) rotate(-7deg)" }, { offset: 1, opacity: 1, transform: "translateY(0px) rotate(5deg)" }] } }),
        ]),
      ], { m: { "grid-template-columns": "1fr", "padding-top": "36px", "padding-bottom": "64px", gap: "36px" } }),
    ]),
    F("Contents", { background: COBALT, color: "#ffffff", padding: "112px 0px 112px 0px" }, [
      F("Contents inner", { ...shell(), ...col(0) }, [
        H("Five chapters, one for each week", "h2", { ...display(64), "max-width": "700px", "margin-bottom": "56px" }, { m: { "font-size": "42px" }, textReveal: "lines" }),
        chapter(3, "Start with ten names", "Who to tell first, and a message that doesn’t feel like selling to your friends.", 0),
        chapter(8, "Be easy to find", "The four places people look for a business like yours, and what to put on each.", 1),
        chapter(12, "Ask for the second sale", "Why a returning customer is worth more than a new one, and the note that brings them back.", 2),
        chapter(17, "Borrow an audience", "How to work with neighbours who already serve the people you want to meet.", 3),
        chapter(21, "Keep count", "One page to track what works, so week six is easier than week one.", 4),
      ]),
    ], { m: { padding: "72px 0px 72px 0px" } }),
    F("Inside", { background: PALE, padding: "112px 0px 120px 0px" }, [
      F("Inside inner", { ...shell(1080), ...col(56), "align-items": "center" }, [
        F("Inside intro", { ...col(16), "text-align": "center", "align-items": "center" }, [
          H("Have a look at page four", "h2", { ...display(64), color: INK }, { m: { "font-size": "42px" } }),
          P("Every chapter ends with something to fill in. This is the first one.", { "font-size": "19px", "line-height": "1.5", "max-width": "480px" }),
        ]),
        F("Spread", { ...grid("1fr 1fr", 0), width: "100%", "box-shadow": "0px 40px 70px -30px rgba(94,62,0,.45)", "border-radius": "6px", overflow: "hidden" }, [
          paper("Left page", [
            H("Start with ten names", "h3", { "font-family": DISPLAY, "font-size": "34px", "line-height": "1.05", "font-weight": "800", "letter-spacing": "-0.03em" }),
            P("Your first customers already know you, or know someone who does. Write down ten people who have the problem you solve. Not ten people who will be polite about it.", { "font-size": "17px", "line-height": "1.65" }),
            P("Send each of them a message this week. Say what you’ve started, who it’s for, and ask one question: who do you know that needs this?", { "font-size": "17px", "line-height": "1.65" }),
            P("Most will answer. Two or three will send you somebody. That’s how the first ten become the next thirty.", { "font-size": "17px", "line-height": "1.65" }),
            P("4", { "font-size": "14px", "margin-top": "auto", color: "#6A6148" }),
          ], { "border-right": "1px solid #E8DEC0" }, {}),
          paper("Right page", [
            H("My ten names", "h3", { "font-family": DISPLAY, "font-size": "34px", "line-height": "1.05", "font-weight": "800", "letter-spacing": "-0.03em", color: COBALT }),
            F("Lines", { ...col(0) }, [1, 2, 3, 4, 5, 6, 7].map(line)),
            P("5", { "font-size": "14px", "margin-top": "auto", "text-align": "right", color: "#6A6148" }),
          ], { background: "linear-gradient(90deg, #F1E8CF 0px, #FFFDF6 40px)" }),
        ], { m: { "grid-template-columns": "1fr" }, motion: onEnter(0, "translateY(60px)", 1100) }),
      ]),
    ], { m: { padding: "72px 0px 80px 0px" } }),
    F("Author", { background: YELLOW, color: INK, padding: "120px 0px 40px 0px" }, [
      F("Author inner", { ...shell(1000), ...col(36) }, [
        H("“I opened my first shop with no list, no followers and a very quiet phone. This is the guide I wanted that month.”", "h2", { "font-family": DISPLAY, "font-size": "50px", "line-height": "1.08", "font-weight": "600", "letter-spacing": "-0.035em", "text-wrap": "pretty" }, { m: { "font-size": "32px" }, textReveal: "lines" }),
        P("Your name, founder of Maple & Finch", { "font-size": "18px", "font-weight": "600" }),
      ]),
    ], { m: { padding: "80px 0px 24px 0px" } }),
    F("Close", { background: YELLOW, color: INK, padding: "72px 0px 32px 0px" }, [
      F("Close inner", { ...shell(1000), ...col(0) }, [
        F("Close row", { ...row(32), "justify-content": "space-between", "border-top": `3px solid ${INK}`, padding: "40px 0px 88px 0px" }, [
          H("Start on chapter one tonight.", "h2", { ...display(44), "max-width": "480px" }, { m: { "font-size": "34px" } }),
          B("Get the free guide", "#get", { padding: "20px 30px 20px 30px", "font-size": "18px", "font-weight": "700", "border-radius": "12px", background: INK, color: "#ffffff" }),
        ], { m: { "flex-direction": "column", "align-items": "flex-start", "padding-bottom": "56px" } }),
        P("Maple & Finch, 12 Pine Street", { "font-size": "15px" }),
      ]),
    ], { m: { padding: "40px 0px 28px 0px" } }),
  ],
};

const moment = (when, title, body) => F(title, { ...col(10), "border-top": `3px solid ${INK}`, "padding-top": "22px" }, [
  P(when, { "font-size": "16px", "font-weight": "700", color: COBALT }),
  H(title, "h3", { "font-family": DISPLAY, "font-size": "28px", "line-height": "1.08", "font-weight": "700", "letter-spacing": "-0.03em" }),
  P(body, { "font-size": "17px", "line-height": "1.55" }),
]);

export const guideThanks = {
  key: "guide-thanks", design,
  children: () => [
    F("Thank you", { background: YELLOW, color: INK, overflow: "hidden", position: "relative" }, [
      brand(null),
      F("Thank you body", { ...shell(), ...grid("1.25fr 1fr", 48), "align-items": "center", "padding-top": "56px", "padding-bottom": "88px" }, [
        F("Copy", { ...col(24) }, [
          H("It’s on its way", "h1", display(112), { m: { "font-size": "68px" }, t: { "font-size": "80px" }, motion: onLoad(0) }),
          P("Check your inbox for an email from Maple & Finch. If it isn’t there in five minutes, have a look in spam or promotions.", { "font-size": "20px", "line-height": "1.5", "max-width": "480px" }, { m: { "font-size": "18px" }, motion: onLoad(100) }),
        ]),
        F("Book stage", { display: "grid", "place-items": "center" }, [
          book(0.72, { motion: { ...onLoad(150, "none", 1400), keyframes: [{ offset: 0, opacity: 0, transform: "translateX(260px) rotate(24deg)" }, { offset: 1, opacity: 1, transform: "translateX(0px) rotate(5deg)" }] } }),
        ]),
      ], { m: { "grid-template-columns": "1fr", "padding-top": "36px", "padding-bottom": "64px" } }),
    ]),
    F("What happens next", { background: PALE, color: INK, padding: "88px 0px 96px 0px" }, [
      F("Moments", { ...shell(), ...grid("1fr 1fr 1fr", 40) }, [
        moment("Now", "Open the email", "The guide is attached, and there’s a link in case your phone won’t open it."),
        moment("Tonight", "Write your ten names", "Page five has space for them. It takes about ten minutes."),
        moment("This week", "Send the first message", "Chapter one has the words. Change them until they sound like you."),
      ], { m: { "grid-template-columns": "1fr", gap: "36px" } }),
    ], { m: { padding: "64px 0px 64px 0px" } }),
    F("Next step", { background: COBALT, color: "#ffffff", padding: "104px 0px 104px 0px" }, [
      F("Next step inner", { ...shell(), ...grid("1.3fr 1fr", 56), "align-items": "end" }, [
        H("Want a second pair of eyes on your list?", "h2", { ...display(66), "line-height": "1" }, { m: { "font-size": "42px" }, textReveal: "lines" }),
        F("Offer", { ...col(24), "align-items": "flex-start" }, [
          P("Book a free 20-minute call. Bring your ten names and we’ll work out who to message first.", { "font-size": "19px", "line-height": "1.55", color: "rgba(255,255,255,.88)" }),
          B("Choose a time", "#", { padding: "20px 30px 20px 30px", "font-size": "18px", "font-weight": "700", "border-radius": "12px", background: YELLOW, color: INK }),
        ]),
      ], { m: { "grid-template-columns": "1fr", gap: "28px" } }),
    ], { m: { padding: "72px 0px 72px 0px" } }),
  ],
};
