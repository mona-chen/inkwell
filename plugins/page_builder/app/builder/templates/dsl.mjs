// Small helpers for writing page templates as Builder element trees.
// `o` holds element settings plus: m (mobile styles), t (tablet styles), hover (desktop hover styles).
const node = (type, settings, base, o = {}, children) => {
  const { m, t, hover, ...rest } = o;
  return {
    type,
    settings: { ...settings, ...rest },
    styles: { desktop: { base, ...(hover ? { hover } : {}) }, ...(t ? { tablet: { base: t } } : {}), ...(m ? { mobile: { base: m } } : {}) },
    ...(children ? { children: children.filter(Boolean) } : {}),
  };
};

export const F = (label, base = {}, children = [], o = {}) => node("frame", { label, tag: "div" }, { display: "block", "min-width": "0px", "min-height": "0px", ...base }, o, children);
export const H = (text, tag, base = {}, o = {}) => node("heading", { text, tag }, { margin: "0px", "text-wrap": "balance", ...base }, o);
export const P = (text, base = {}, o = {}) => node("paragraph", { text }, { margin: "0px", ...base }, o);
export const B = (text, url, base = {}, o = {}) => node("button", { text, url }, { width: "fit-content", height: "fit-content", "white-space": "nowrap", transition: "transform .2s ease, background-color .2s ease, color .2s ease", ...base }, { hover: { transform: "translateY(-2px)" }, ...o });
export const L = (text, url, base = {}, o = {}) => node("link", { text, url }, { color: "inherit", "text-decoration": "none", ...base }, o);

export const col = (gap = 0) => ({ display: "flex", "flex-direction": "column", gap: `${gap}px` });
export const row = (gap = 0) => ({ display: "flex", "flex-direction": "row", "align-items": "center", gap: `${gap}px` });
export const grid = (columns, gap = 0) => ({ display: "grid", "grid-template-columns": columns, gap: `${gap}px` });
export const shell = (max = 1200) => ({ width: "100%", "max-width": `${max}px`, margin: "0px auto 0px auto", padding: "0px 28px 0px 28px" });
export const cover = { position: "absolute", top: "0px", right: "0px", bottom: "0px", left: "0px" };

export const EASE = "cubic-bezier(.16,1,.3,1)";
const motion = (trigger, from, duration, delay) => ({ enabled: true, trigger, duration, delay, easing: EASE, keyframes: [{ offset: 0, ...from }, { offset: 1, opacity: 1, transform: "none" }] });
export const onLoad = (delay = 0, from = "translateY(24px)", duration = 1000) => motion("load", { opacity: 0, transform: from }, duration, delay);
export const onEnter = (delay = 0, from = "translateY(28px)", duration = 900) => motion("enter", { opacity: 0, transform: from }, duration, delay);

// The sign-up spot. Sites connected to Convert get a form in the page's own colours; others get a button.
export const signUp = ({ form, text, look, button = {}, id }) => form
  ? { type: "convert-form", settings: { form_id: form === true ? "" : form, layout: "stacked", look: "page", hideIntro: true, ...(id ? { cssId: id } : {}), ...look }, styles: { desktop: { base: {} } } }
  : B(text, "mailto:hello@example.com", { padding: "18px 28px 18px 28px", "font-size": "18px", "font-weight": "700", "border-radius": `${look.fieldRadius}px`, background: look.buttonColor, color: look.buttonTextColor, ...button }, id ? { cssId: id } : {});
