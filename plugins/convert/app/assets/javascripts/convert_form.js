(function () {
  "use strict";

  if (window.__inkConvertFormsLoaded) { return; }
  window.__inkConvertFormsLoaded = true;

  var COOKIE_MAX_AGE = 31536000;
  var UTM_KEYS = ["source", "medium", "campaign", "term", "content"];
  var counter = 0;

  function getCookie(name) {
    var pattern = new RegExp("(?:^|; )" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)");
    var match = document.cookie.match(pattern);
    return match ? decodeURIComponent(match[1]) : "";
  }

  function setCookie(name, value) {
    document.cookie = name + "=" + encodeURIComponent(value) + "; Path=/; Max-Age=" + COOKIE_MAX_AGE + "; SameSite=Lax";
  }

  function ensureVisitorToken() {
    var token = getCookie("ink_vt");
    if (/^[0-9a-f]{32}$/i.test(token)) { return token; }
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) { window.crypto.getRandomValues(bytes); }
    else { for (var i = 0; i < 16; i++) { bytes[i] = Math.floor(Math.random() * 256); } }
    token = Array.prototype.map.call(bytes, function (byte) { return ("0" + byte.toString(16)).slice(-2); }).join("");
    setCookie("ink_vt", token);
    return token;
  }

  function queryParams() {
    var result = {};
    try {
      var params = new URLSearchParams(window.location.search);
      UTM_KEYS.forEach(function (key) {
        var value = params.get("utm_" + key);
        if (value) { result[key] = value; }
      });
    } catch (error) {}
    return result;
  }

  function humanize(name) {
    return String(name || "").replace(/[_-]+/g, " ").replace(/\b\w/g, function (letter) { return letter.toUpperCase(); });
  }

  function safeUrl(url) {
    if (!url || typeof url !== "string") { return ""; }
    if (url.charAt(0) === "/" && url.charAt(1) !== "/") { return url; }
    if (/^https?:\/\//i.test(url)) { return url; }
    return "";
  }

  function appendStyles() {
    if (document.getElementById("ink-convert-form-styles")) { return; }
    var style = document.createElement("style");
    style.id = "ink-convert-form-styles";
    style.textContent =
      ".ink-convert-form-form{display:flex;flex-direction:column;gap:12px;width:100%}" +
      ".ink-convert-form-form.is-inline{flex-direction:row;flex-wrap:wrap;align-items:flex-end}" +
      ".ink-convert-form-form.is-inline .ink-convert-form-field{flex:1 1 180px;min-width:160px}" +
      ".ink-convert-form-field{display:flex;flex-direction:column;gap:4px;border:0;padding:0;margin:0;min-width:0}" +
      ".ink-convert-form-field label,.ink-convert-form-field legend{font-size:.875rem;font-weight:600;padding:0}" +
      ".ink-convert-form-field input,.ink-convert-form-field textarea,.ink-convert-form-field select{width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:6px;font:inherit;background:#fff;color:#0f172a;box-sizing:border-box}" +
      ".ink-convert-form-field textarea{min-height:96px}" +
      ".ink-convert-form-field input[type=checkbox],.ink-convert-form-field input[type=radio]{width:auto;padding:0}" +
      ".ink-convert-form-field input[aria-invalid=true],.ink-convert-form-field textarea[aria-invalid=true],.ink-convert-form-field select[aria-invalid=true]{border-color:#b91c1c}" +
      ".ink-convert-form-choice{display:flex;align-items:center;gap:8px;font-weight:400}" +
      ".ink-convert-form-help{color:#64748b;font-size:.8125rem;margin:0}" +
      ".ink-convert-form-error{color:#b91c1c;font-size:.8125rem;margin:0}" +
      ".ink-convert-form-general-error{padding:10px 12px;border:1px solid #fecaca;background:#fef2f2;color:#991b1b;border-radius:6px;margin:0}" +
      ".ink-convert-form-success{padding:12px 14px;border:1px solid #bbf7d0;background:#f0fdf4;color:#166534;border-radius:6px;margin:0}" +
      ".ink-convert-form-loading{color:#64748b;font-size:.875rem;margin:0}" +
      ".ink-convert-form-button{padding:10px 18px;border:0;border-radius:6px;background:#0f172a;color:#fff;font:inherit;font-weight:600;cursor:pointer;align-self:flex-start}" +
      ".ink-convert-form-button[disabled]{opacity:.6;cursor:default}";
    document.head.appendChild(style);
  }

  function normalizeOptions(options) {
    if (!Array.isArray(options)) { return []; }
    return options.map(function (option) {
      if (option && typeof option === "object") {
        var value = option.value == null ? (option.id == null ? "" : option.id) : option.value;
        var label = option.label == null ? (option.name == null ? value : option.name) : option.label;
        return { value: String(value), label: String(label) };
      }
      return { value: String(option), label: String(option) };
    });
  }

  function normalizeField(raw, index) {
    var field = raw && typeof raw === "object" ? raw : { name: "field_" + index };
    var name = String(field.name || field.key || field.id || ("field_" + index));
    var options = normalizeOptions(field.options || field.choices);
    var type = String(field.type || (options.length ? "select" : "text")).toLowerCase();
    if (type === "string") { type = "text"; }
    if (type === "dropdown") { type = "select"; }
    if (type === "long_text" || type === "longtext") { type = "textarea"; }
    if (type === "bool" || type === "boolean") { type = "checkbox"; }
    return {
      name: name,
      label: String(field.label || field.title || humanize(name)),
      type: type,
      required: field.required === true || field.required === "true" || field.required === 1,
      placeholder: String(field.placeholder || ""),
      help: String(field.help || field.help_text || field.description || ""),
      options: options,
      multiple: field.multiple === true,
      value: field.value == null ? "" : String(field.value)
    };
  }

  function normalizeConfig(data, container) {
    var form = data && (data.form || data.data || data) || {};
    var fields = Array.isArray(form.fields) ? form.fields : (Array.isArray(data && data.fields) ? data.fields : []);
    var success = (form.success && typeof form.success === "object") ? form.success : {};
    if (!success.message) { success.message = (data && data.success_message) || form.success_message || ""; }
    if (!success.redirect_url) { success.redirect_url = (data && data.redirect_url) || form.redirect_url || ""; }
    var submitLabel = container.getAttribute("data-convert-button-text") || form.submit_label || form.button_text || (data && data.submit_label) || "Submit";
    return {
      title: String(form.title || (data && data.title) || ""),
      fields: fields.map(normalizeField),
      success: success,
      submitLabel: String(submitLabel)
    };
  }

  function extractErrors(data) {
    var fields = {};
    var general = [];

    function push(name, message) {
      if (message == null || message === "") { return; }
      var text = String(message);
      var key = name == null ? "" : String(name);
      if (!key || key === "base" || key === "_base" || key === "general") {
        general.push(text);
      } else {
        fields[key] = fields[key] || [];
        fields[key].push(text);
      }
    }

    function consume(value) {
      if (!value) { return; }
      if (Array.isArray(value)) {
        value.forEach(function (item) {
          if (typeof item === "string") { general.push(item); }
          else if (item && typeof item === "object") {
            var field = item.field || item.name || item.attribute || item.key;
            var messages = item.message || item.messages || item.error || item.detail;
            if (Array.isArray(messages)) { messages.forEach(function (message) { push(field, message); }); }
            else { push(field, messages); }
          }
        });
      } else if (typeof value === "object") {
        Object.keys(value).forEach(function (key) {
          var messages = value[key];
          if (Array.isArray(messages)) {
            messages.forEach(function (message) { push(key, message && typeof message === "object" ? (message.message || message.error) : message); });
          } else if (messages && typeof messages === "object") {
            push(key, messages.message || messages.error);
          } else {
            push(key, messages);
          }
        });
      } else {
        general.push(String(value));
      }
    }

    if (data) {
      consume(data.errors);
      consume(data.field_errors);
      consume(data.details);
      if (data.error && typeof data.error === "string") { general.push(data.error); }
      if (data.message && typeof data.message === "string") { general.push(data.message); }
    }

    return { fields: fields, general: general.filter(function (item, index, list) { return item && list.indexOf(item) === index; }) };
  }

  function buildForm(container, config, formId, convertUrl) {
    var layout = container.getAttribute("data-convert-layout") === "inline" ? "inline" : "stacked";
    var form = document.createElement("form");
    form.className = "ink-convert-form-form is-" + layout;
    form.setAttribute("data-convert-form-element", formId);
    form.noValidate = true;

    var generalError = document.createElement("div");
    generalError.className = "ink-convert-form-general-error";
    generalError.setAttribute("role", "alert");
    generalError.hidden = true;
    form.appendChild(generalError);

    if (config.title) {
      var heading = document.createElement("p");
      heading.className = "ink-convert-form-title";
      heading.textContent = config.title;
      form.appendChild(heading);
    }

    var fieldWrappers = {};

    config.fields.forEach(function (field) {
      var fieldIndex = counter++;
      var idBase = "ink-convert-" + formId.replace(/[^a-zA-Z0-9_-]/g, "") + "-" + fieldIndex;
      var controlId = idBase + "-" + field.name.replace(/[^a-zA-Z0-9_-]/g, "");
      var helpId = idBase + "-help";
      var errorId = idBase + "-error";

      if (field.type === "hidden") {
        var hidden = document.createElement("input");
        hidden.type = "hidden";
        hidden.name = field.name;
        hidden.value = field.value;
        form.appendChild(hidden);
        return;
      }

      var wrapper = document.createElement("div");
      wrapper.className = "ink-convert-form-field";
      wrapper.setAttribute("data-convert-field", field.name);

      var describedBy = [];
      var help = null;
      if (field.help) {
        help = document.createElement("p");
        help.className = "ink-convert-form-help";
        help.id = helpId;
        help.textContent = field.help;
        describedBy.push(helpId);
      }

      function applyCommonAttributes(control) {
        control.name = field.name;
        control.id = controlId;
        if (field.required) {
          control.required = true;
          control.setAttribute("aria-required", "true");
        }
        if (field.placeholder && "placeholder" in control) { control.placeholder = field.placeholder; }
        if (describedBy.length) { control.setAttribute("aria-describedby", describedBy.join(" ")); }
      }

      if (field.type === "radio" || (field.type === "checkbox" && field.options.length > 0)) {
        var group = document.createElement("fieldset");
        group.className = "ink-convert-form-field";
        group.setAttribute("data-convert-field", field.name);
        if (field.required) { group.setAttribute("aria-required", "true"); }
        var legend = document.createElement("legend");
        legend.textContent = field.label + (field.required ? " *" : "");
        group.appendChild(legend);
        (field.options.length ? field.options : [{ value: field.value || "1", label: field.label }]).forEach(function (option, optionIndex) {
          var optionId = controlId + "-" + optionIndex;
          var choice = document.createElement("label");
          choice.className = "ink-convert-form-choice";
          choice.htmlFor = optionId;
          var input = document.createElement("input");
          input.type = field.type;
          input.value = option.value;
          input.id = optionId;
          input.name = field.name;
          if (field.required && optionIndex === 0) { input.required = true; }
          if (describedBy.length) { input.setAttribute("aria-describedby", describedBy.join(" ")); }
          var text = document.createElement("span");
          text.textContent = option.label;
          choice.appendChild(input);
          choice.appendChild(text);
          group.appendChild(choice);
        });
        if (field.help) { group.appendChild(help); }
        wrapper = group;
      } else if (field.type === "checkbox") {
        var checkboxLabel = document.createElement("label");
        checkboxLabel.className = "ink-convert-form-choice";
        checkboxLabel.htmlFor = controlId;
        var checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = field.value || "1";
        applyCommonAttributes(checkbox);
        var checkboxText = document.createElement("span");
        checkboxText.textContent = field.label + (field.required ? " *" : "");
        checkboxLabel.appendChild(checkbox);
        checkboxLabel.appendChild(checkboxText);
        wrapper.appendChild(checkboxLabel);
        if (help) { wrapper.appendChild(help); }
      } else if (field.type === "select") {
        var selectLabel = document.createElement("label");
        selectLabel.htmlFor = controlId;
        selectLabel.textContent = field.label + (field.required ? " *" : "");
        var select = document.createElement("select");
        applyCommonAttributes(select);
        if (field.multiple) { select.multiple = true; }
        if (!field.required || field.placeholder) {
          var placeholderOption = document.createElement("option");
          placeholderOption.value = "";
          placeholderOption.textContent = field.placeholder || "Select…";
          select.appendChild(placeholderOption);
        }
        field.options.forEach(function (option) {
          var optionElement = document.createElement("option");
          optionElement.value = option.value;
          optionElement.textContent = option.label;
          if (option.value === field.value) { optionElement.selected = true; }
          select.appendChild(optionElement);
        });
        wrapper.appendChild(selectLabel);
        wrapper.appendChild(select);
        if (help) { wrapper.appendChild(help); }
      } else {
        var label = document.createElement("label");
        label.htmlFor = controlId;
        label.textContent = field.label + (field.required ? " *" : "");
        var control;
        if (field.type === "textarea") {
          control = document.createElement("textarea");
          control.value = field.value;
        } else {
          control = document.createElement("input");
          var allowedTypes = ["text", "email", "tel", "url", "number", "date", "time", "search", "password"];
          control.type = allowedTypes.indexOf(field.type) >= 0 ? field.type : "text";
          control.value = field.value;
        }
        applyCommonAttributes(control);
        wrapper.appendChild(label);
        wrapper.appendChild(control);
        if (help) { wrapper.appendChild(help); }
      }

      var error = document.createElement("p");
      error.className = "ink-convert-form-error";
      error.id = errorId;
      error.setAttribute("role", "alert");
      error.hidden = true;
      wrapper.appendChild(error);
      describedBy.push(errorId);
      wrapper.querySelectorAll("input,textarea,select").forEach(function (control) {
        control.setAttribute("aria-describedby", describedBy.join(" "));
      });

      fieldWrappers[field.name] = { wrapper: wrapper, error: error, errorId: errorId, field: field };
      form.appendChild(wrapper);
    });

    var submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "ink-convert-form-button";
    submit.textContent = config.submitLabel;
    form.appendChild(submit);

    function clearErrors() {
      generalError.hidden = true;
      generalError.textContent = "";
      Object.keys(fieldWrappers).forEach(function (name) {
        var entry = fieldWrappers[name];
        entry.error.hidden = true;
        entry.error.textContent = "";
        entry.wrapper.querySelectorAll("[aria-invalid]").forEach(function (control) { control.removeAttribute("aria-invalid"); });
      });
    }

    function showErrors(errors) {
      clearErrors();
      if (errors.general.length) {
        generalError.textContent = errors.general.join(" ");
        generalError.hidden = false;
      }
      var firstInvalid = null;
      Object.keys(errors.fields).forEach(function (name) {
        var entry = fieldWrappers[name];
        if (!entry) {
          errors.general.push(errors.fields[name].join(" "));
          return;
        }
        entry.error.textContent = errors.fields[name].join(" ");
        entry.error.hidden = false;
        entry.wrapper.querySelectorAll("input,textarea,select").forEach(function (control) {
          control.setAttribute("aria-invalid", "true");
          if (!firstInvalid) { firstInvalid = control; }
        });
      });
      if (errors.general.length) {
        generalError.textContent = errors.general.join(" ");
        generalError.hidden = false;
      }
      if (firstInvalid && firstInvalid.focus) { firstInvalid.focus(); }
    }

    function collectFields(formData) {
      var payload = {};
      config.fields.forEach(function (field) {
        if (field.type === "hidden") {
          payload[field.name] = formData.get(field.name) == null ? field.value : formData.get(field.name);
        } else if (field.type === "checkbox" && field.options.length > 0) {
          payload[field.name] = formData.getAll(field.name);
        } else if (field.type === "checkbox") {
          payload[field.name] = formData.get(field.name) === null ? "" : formData.get(field.name);
        } else if (field.type === "radio") {
          payload[field.name] = formData.get(field.name) || "";
        } else if (field.type === "select" && field.multiple) {
          payload[field.name] = formData.getAll(field.name);
        } else {
          var value = formData.get(field.name);
          payload[field.name] = value == null ? "" : value;
        }
      });
      return payload;
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      clearErrors();
      var originalLabel = submit.textContent;
      submit.disabled = true;
      submit.textContent = "Submitting…";

      var utm = queryParams();
      var body = document.body || {};
      var pageId = body.dataset && body.dataset.convertPageId ? Number(body.dataset.convertPageId) : null;
      var siteIdRaw = container.getAttribute("data-convert-site-id") || (body.dataset && body.dataset.convertSiteId) || "";
      var siteId = siteIdRaw === "" ? null : (isNaN(Number(siteIdRaw)) ? siteIdRaw : Number(siteIdRaw));
      var context = {
        visitor_token: ensureVisitorToken(),
        site_id: siteId,
        page_id: pageId,
        url: window.location.href,
        referrer: document.referrer || "",
        utm_source: utm.source || "",
        utm_medium: utm.medium || "",
        utm_campaign: utm.campaign || "",
        utm_term: utm.term || "",
        utm_content: utm.content || ""
      };

      fetch(convertUrl + "/public/forms/" + encodeURIComponent(formId) + "/submissions", {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ fields: collectFields(new FormData(form)), context: context })
      }).then(function (response) {
        return response.text().then(function (text) {
          var json = {};
          try { json = text ? JSON.parse(text) : {}; } catch (error) { json = {}; }
          if (!response.ok) {
            var error = new Error("Request failed");
            error.status = response.status;
            error.payload = json;
            throw error;
          }
          return json;
        });
      }).then(function (json) {
        setCookie("ink_vid", "1");
        var success = config.success || {};
        var redirect = json && json.success && json.success.redirect_url;
        redirect = redirect || (json && (json.redirect_url || json.redirectUrl));
        redirect = redirect || success.redirect_url;
        var target = safeUrl(redirect);
        if (target) {
          window.location.assign(target);
          return;
        }
        var message = (json && (json.message || json.success_message)) || (json && json.success && json.success.message) || success.message || "Thank you!";
        var successBox = document.createElement("p");
        successBox.className = "ink-convert-form-success";
        successBox.setAttribute("role", "status");
        successBox.setAttribute("tabindex", "-1");
        successBox.textContent = String(message);
        form.replaceWith(successBox);
        if (successBox.focus) { successBox.focus(); }
      }).catch(function (error) {
        if (error && error.payload) {
          showErrors(extractErrors(error.payload));
        } else {
          showErrors({ fields: {}, general: ["We could not submit the form. Please check your connection and try again."] });
        }
        submit.disabled = false;
        submit.textContent = originalLabel;
      });
    });

    return form;
  }

  function initForm(container) {
    if (!container || container.getAttribute("data-convert-ready") === "true") { return; }
    var formId = container.getAttribute("data-convert-form");
    var convertUrl = (container.getAttribute("data-convert-url") || "").replace(/\/+$/, "");
    if (!formId || !convertUrl) { return; }

    container.setAttribute("data-convert-ready", "true");
    appendStyles();
    var loading = document.createElement("p");
    loading.className = "ink-convert-form-loading";
    loading.textContent = "Loading form…";
    container.replaceChildren(loading);

    fetch(convertUrl + "/public/forms/" + encodeURIComponent(formId), {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      headers: { "Accept": "application/json" }
    }).then(function (response) {
      if (!response.ok) { throw new Error("HTTP " + response.status); }
      return response.json();
    }).then(function (data) {
      container.replaceChildren(buildForm(container, normalizeConfig(data, container), formId, convertUrl));
    }).catch(function () {
      var error = document.createElement("p");
      error.className = "ink-convert-form-general-error";
      error.setAttribute("role", "alert");
      error.textContent = "This form is temporarily unavailable.";
      container.replaceChildren(error);
      container.removeAttribute("data-convert-ready");
    });
  }

  function initAll() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-convert-form]"), initForm);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})();
