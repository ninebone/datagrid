# Security Policy

## Supported Versions

Latest release of `@ninebone/datagrid` receives security fixes.

## Threat Model & Trust Boundaries

`@ninebone/datagrid` is a browser-side data grid component. It does not perform network exfiltration, credential collection, or filesystem/OS access.

Please treat the following inputs as **trusted developer/application configuration only**:

- **Expressions (`data-expr`, group/row expressions):** `ExprEngine` may compile expressions using `Function()` when dynamic evaluation is enabled. Never pass end-user input, URL parameters, or untrusted CSV/JSON schemas directly into expressions.
- **HTML rendering & tab captions:** If HTML cell rendering or custom tab captions are used, escape plain text captions and sanitize untrusted HTML (for example with DOMPurify) before passing values to the grid.
- **Content Security Policy (CSP):** Applications that disallow `'unsafe-eval'` should avoid relying on dynamic `Function()` expressions.

## Reporting a Vulnerability

If you discover a security issue, please report it privately via the repository's GitHub Security Advisories or email `nandoo@hanmail.net` with reproduction details before public disclosure.