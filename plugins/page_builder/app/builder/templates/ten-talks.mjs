import { F, H, P, B, col, row, grid, shell, onLoad, onEnter, signUp } from "./dsl.mjs";

const HOT = "#FF4B1F", BLACK = "#160B08", PINK = "#FFD3DF", BONE = "#FFF3EE";
const DISPLAY = "Anton";
const poster = (size, extra = {}) => ({ "font-family": DISPLAY, "font-size": size, "font-weight": "400", "line-height": "0.98", "letter-spacing": "-0.01em", "text-transform": "uppercase", ...extra });
const LOOK = { fieldColor: "#ffffff", fieldTextColor: BLACK, fieldBorderColor: BLACK, buttonColor: BLACK, buttonTextColor: "#ffffff", fieldRadius: 4 };

const fact = (label, value) => F(label, { ...col(2) }, [
  P(label, { "font-size": "14px", "font-weight": "600" }),
  P(value, { "font-family": DISPLAY, "font-size": "28px", "line-height": "1.12", "text-transform": "uppercase" }),
]);

const slot = (time, who, talk, quiet) => F(`${time} ${who}`, { ...grid("150px 1.1fr 1fr", 32), "align-items": "center", padding: quiet ? "16px 0px 16px 0px" : "24px 0px 24px 0px", "border-top": "2px solid rgba(255,211,223,.28)", transition: "padding .3s ease" }, [
  P(time, { "font-family": DISPLAY, "font-size": quiet ? "24px" : "34px", "line-height": "1", color: HOT, "font-variant-numeric": "tabular-nums" }),
  H(who, "h3", quiet ? { "font-family": "Archivo", "font-size": "19px", "font-weight": "600", "line-height": "1.2" } : poster("50px"), quiet ? {} : { m: { "font-size": "34px" } }),
  P(talk, { "font-size": "18px", "line-height": "1.45", color: PINK }),
], { m: { "grid-template-columns": "1fr", gap: "6px" }, motion: onEnter(0, "translateY(24px)", 700) });

const practical = (title, body) => F(title, { ...col(12), "border-top": `4px solid ${BLACK}`, "padding-top": "20px" }, [
  H(title, "h3", poster("30px")),
  P(body, { "font-size": "17px", "line-height": "1.55" }),
]);

export const tenTalks = {
  key: "ten-talks",
  design: {
    colors: { background: HOT, surface: PINK, text: BLACK, muted: "#5B2A1C", accent: BLACK, accentContrast: "#FFFFFF", border: BLACK },
    spacing: { pageGutter: 0, sectionGap: 0 },
    typography: { fontFamily: "Archivo", headingFamily: DISPLAY },
  },
  children: ({ form }) => [
    F("Hero", { position: "relative", overflow: "hidden", background: HOT, color: BLACK, padding: "26px 0px 110px 0px" }, [
      F("Top line", { ...shell(1360), ...row(24), "justify-content": "space-between", "font-weight": "700" }, [
        P("The Assembly Rooms presents", { "font-size": "16px", "font-weight": "700" }, { m: { "font-size": "14px" } }),
        P("Thursday 14 May", { "font-size": "16px", "font-weight": "700", "white-space": "nowrap" }, { m: { "font-size": "14px" } }),
      ]),
      H("Ten talks,\nten minutes each", "h1", poster("14vw", { "line-height": "1.04", "text-align": "center", "white-space": "pre", "text-wrap": "nowrap", "max-width": "none", width: "100%", "margin-top": "14px" }), { m: { "font-size": "14.4vw", "margin-top": "30px" }, motion: onLoad(0, "translateY(80px)", 1100) }),
      F("Ticket", { ...shell(1080), padding: "0px 28px 0px 28px", "margin-top": "18px", position: "relative", "z-index": "2" }, [
        F("Ticket paper", { ...grid("1fr 1fr", 0), background: PINK, color: BLACK, "border-radius": "14px", transform: "rotate(-1.6deg)", "mask-image": "radial-gradient(circle 20px at 50% 0px, transparent 98%, #000), radial-gradient(circle 20px at 50% 100%, transparent 98%, #000)", "mask-composite": "intersect" }, [
          F("Details", { ...col(28), "justify-content": "space-between", padding: "44px 44px 40px 44px" }, [
            H("Admit one curious person", "h2", poster("58px"), { m: { "font-size": "42px" } }),
            P("An evening of short talks from people who do interesting work nearby. No slides, no pitches, and a bell that rings at ten minutes.", { "font-size": "18px", "line-height": "1.5" }),
            F("Facts", { ...grid("1fr 1fr", 22) }, [
              fact("Doors", "6.30 pm"), fact("First talk", "7 pm sharp"), fact("Where", "Assembly Rooms, Mill Street"), fact("Cost", "Free"),
            ]),
          ], { m: { padding: "36px 26px 30px 26px" } }),
          F("Stub", { ...col(20), "justify-content": "center", padding: "44px 44px 40px 44px", "border-left": `3px dashed ${BLACK}` }, [
            H("Save my seat", "h2", poster("38px")),
            signUp({ form, look: LOOK, text: "Email us for a seat" }),
          ], { cssId: "seat", m: { padding: "30px 26px 36px 26px", "border-left": "0px solid transparent", "border-top": `3px dashed ${BLACK}` } }),
        ], { m: { "grid-template-columns": "1fr", transform: "none", "mask-image": "none" } }),
      ], { m: { "margin-top": "28px", padding: "0px 16px 0px 16px" }, motion: onLoad(260, "translateY(160px) rotate(6deg)", 1200) }),
    ], { m: { padding: "20px 0px 64px 0px" } }),
    F("Running order", { background: BLACK, color: BONE, padding: "120px 0px 120px 0px" }, [
      F("Running order inner", { ...shell(1240), ...col(0) }, [
        H("Running order", "h2", { ...poster("112px"), color: PINK, "margin-bottom": "48px" }, { m: { "font-size": "58px", "margin-bottom": "28px" }, textReveal: "words" }),
        slot("6.30", "Doors, drinks and finding a chair", "The bar takes cards. Coats go upstairs.", true),
        slot("7.00", "Ines Marlow", "What a lighthouse keeper’s diary taught me about boredom"),
        slot("7.12", "Kofi Adjei", "Fixing radios with my grandfather, and the one we never fixed"),
        slot("7.24", "Priya Raman", "Why every town should have one terrible sculpture"),
        slot("7.36", "Tom Haldane", "Four hundred loaves: a year of baking for strangers"),
        slot("7.50", "Interval", "Twenty minutes. Talk to someone you didn’t come with.", true),
        slot("8.10", "Six more, announced at the door", "We keep these secret. It’s half the fun.", true),
        slot("9.20", "Last bell", "Stay for a drink, or don’t. You’ve earned either.", true),
      ]),
    ], { m: { padding: "72px 0px 72px 0px" } }),
    F("Good to know", { background: PINK, color: BLACK, padding: "110px 0px 110px 0px" }, [
      F("Practicals", { ...shell(1240), ...grid("1fr 1fr 1fr 1fr", 28) }, [
        practical("Getting there", "Five minutes’ walk from the station. Buses 4 and 11 stop outside."),
        practical("Step-free", "There’s a ramp on the Mill Street side and a lift to the hall."),
        practical("Bring a friend", "Each person needs their own seat, so send them this page."),
        practical("Can’t make it?", "Reply to your confirmation and we’ll pass the seat on."),
      ], { m: { "grid-template-columns": "1fr" }, t: { "grid-template-columns": "1fr 1fr" } }),
    ], { m: { padding: "72px 0px 72px 0px" } }),
    F("Close", { background: HOT, color: BLACK, padding: "100px 0px 32px 0px", overflow: "hidden" }, [
      F("Close inner", { ...shell(1360), ...col(36), "align-items": "center", "text-align": "center" }, [
        H("120 chairs.\nOne is yours.", "h2", poster("12vw", { "line-height": "0.96", "white-space": "pre-line", "text-wrap": "nowrap" }), { m: { "font-size": "15vw" }, motion: onEnter(0, "translateY(60px)") }),
        B("Save my seat", "#seat", { ...poster("30px"), padding: "20px 34px 20px 34px", "border-radius": "4px", background: BLACK, color: "#ffffff" }),
        F("Footer", { ...row(24), width: "100%", "justify-content": "space-between", "margin-top": "72px" }, [
          P("The Assembly Rooms, Mill Street", { "font-size": "15px", "font-weight": "600" }), P("hello@example.com", { "font-size": "15px", "font-weight": "600" }),
        ], { m: { "flex-direction": "column", gap: "6px", "margin-top": "40px" } }),
      ]),
    ], { m: { padding: "72px 0px 28px 0px" } }),
  ],
};

export const tenTalksThanks = {
  key: "ten-talks-thanks",
  design: tenTalks.design,
  children: () => [
    F("Confirmed", { background: PINK, color: BLACK, overflow: "hidden", padding: "26px 0px 96px 0px" }, [
      F("Top line", { ...shell(1360) }, [P("The Assembly Rooms", { "font-size": "16px", "font-weight": "700" })]),
      H("You’re in", "h1", poster("27vw", { "line-height": "1.02", "text-align": "center", "white-space": "nowrap", width: "100%", "max-width": "none", color: HOT }), { m: { "font-size": "27vw", "margin-top": "32px" }, motion: onLoad(0, "translateY(80px)", 1100) }),
      F("Stub row", { ...shell(1080), "margin-top": "-60px", position: "relative", "z-index": "2" }, [
        F("Your stub", { ...grid("1.4fr 1fr 1fr 1fr", 28), "align-items": "end", background: BLACK, color: BONE, "border-radius": "14px", padding: "40px 44px 40px 44px", transform: "rotate(-1.6deg)" }, [
          H("Admit one curious person", "h2", poster("42px", { color: PINK }), { m: { "font-size": "36px" } }),
          fact("Date", "Thursday 14 May"), fact("Doors", "6.30 pm"), fact("Where", "Mill Street"),
        ], { m: { "grid-template-columns": "1fr", padding: "32px 26px 32px 26px", transform: "none", gap: "18px" } }),
      ], { m: { "margin-top": "20px" }, motion: onLoad(260, "translateY(120px) rotate(-8deg)", 1200) }),
    ], { m: { padding: "20px 0px 64px 0px" } }),
    F("Before the night", { background: HOT, color: BLACK, padding: "100px 0px 110px 0px" }, [
      F("Before inner", { ...shell(1240), ...grid("1fr 1fr 1fr", 28) }, [
        practical("Check your email", "Your confirmation is on its way. Show it at the door, on your phone is fine."),
        practical("Be there by 6.50", "The first bell rings at seven and we shut the doors so nobody has to talk over them."),
        practical("Bring someone", "There are still chairs. Send a friend the page you just came from."),
      ], { m: { "grid-template-columns": "1fr" } }),
    ], { m: { padding: "64px 0px 72px 0px" } }),
  ],
};
