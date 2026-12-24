/**
 * markdown-it-containers
 * Observable Framework plugin for :::tabs and :::cards containers.
 *
 * Syntax:
 *
 * ::: tabs
 * ## npm
 * npm install @docmd/core
 *
 * ## yarn
 * yarn add @docmd/core
 * :::
 *
 * ::: cards
 * ## Feature A
 * Description of feature A.
 *
 * ## Feature B icon:rocket
 * Description of feature B.
 * :::
 *
 * ::: card "Title" icon:rocket .my-class
 * Single card content.
 * :::
 *
 * Opener attributes (all optional, space-separated after type keyword):
 *   "Title"      quoted string  — card title / tabs group label
 *   icon:name    Lucide icon name
 *   .classname   extra CSS class on container
 *   cols:N       number of columns for :::cards grid (default: auto)
 *
 * Fences nest by colon count (see markdown-it-fence.js): a ::::card can
 * contain a :::form.
 */

import { colonFenceRule, oncePerPage, pageCounter } from './markdown-it-fence.js';

// ---------------------------------------------------------------------------
// Attribute parser for opener line
// e.g. 'cards "My Group" icon:grid .my-class cols:3'
// ---------------------------------------------------------------------------

function parseOpenerAttrs(attrStr) {
  const attrs = {
    title: '', icon: '', cssClass: '', cols: 0,
  };
  if (!attrStr) return attrs;

  let rest = attrStr;

  const titleMatch = rest.match(/"([^"]*)"/);
  if (titleMatch) {
    attrs.title = titleMatch[1];
    rest = rest.replace(titleMatch[0], '');
  }

  const iconMatch = rest.match(/\bicon:([\w-]+)/);
  if (iconMatch) {
    attrs.icon = iconMatch[1];
    rest = rest.replace(iconMatch[0], '');
  }

  const colsMatch = rest.match(/\bcols:(\d+)/);
  if (colsMatch) {
    attrs.cols = parseInt(colsMatch[1], 10);
    rest = rest.replace(colsMatch[0], '');
  }

  const classMatch = rest.match(/\.([\w-]+)/);
  if (classMatch) {
    attrs.cssClass = classMatch[1];
  }

  return attrs;
}

// ---------------------------------------------------------------------------
// Section splitter
// Splits block content on ## headings into [{title, attrs, body}]
// ---------------------------------------------------------------------------

function splitOnHeadings(content) {
  const lines = content.split('\n');
  const sections = [];
  let current = null;

  for (const line of lines) {
    const headingMatch = line.match(/^##\s+(.*)$/);
    if (headingMatch) {
      if (current) sections.push(current);
      const headingText = headingMatch[1];
      const attrs = parseOpenerAttrs(headingText);
      const cleanTitle = headingText
        .replace(/icon:[\w-]+/, '')
        .replace(/\.[\w-]+/, '')
        .trim();
      current = {
        title: cleanTitle || attrs.title,
        icon: attrs.icon,
        cssClass: attrs.cssClass,
        body: [],
      };
    } else if (current) {
      current.body.push(line);
    }
  }
  if (current) sections.push(current);

  for (const s of sections) {
    while (s.body.length && !s.body[0].trim()) s.body.shift();
    while (s.body.length && !s.body[s.body.length - 1].trim()) s.body.pop();
  }

  return sections;
}

// ---------------------------------------------------------------------------
// Lucide icon SVG stub
// ---------------------------------------------------------------------------

function escAttr(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function iconHtml(name) {
  if (!name) return '';
  return `<svg class="container-icon" aria-hidden="true" width="16" height="16"><use href="#lucide-${escAttr(name)}"/></svg>`;
}

// ---------------------------------------------------------------------------
// Tabs renderer
// ---------------------------------------------------------------------------

// Numbers the tab groups on a page, for unique IDs.
const nextTabGroup = pageCounter();

function renderTabs(content, attrs, md, env) {
  const sections = splitOnHeadings(content);
  if (!sections.length) return '<div class="tabs-container"></div>';

  const groupId = `tabs-${nextTabGroup(env)}`;
  const extraClass = attrs.cssClass ? ` ${escAttr(attrs.cssClass)}` : '';
  const ariaLabel = attrs.title ? ` aria-label="${escAttr(attrs.title)}"` : '';

  let html = `<div class="tabs-container${extraClass}" data-tabs-group="${escAttr(groupId)}">\n`;

  html += `  <div class="tabs-nav" role="tablist"${ariaLabel}>\n`;
  sections.forEach((s, i) => {
    const tabId = `${groupId}-tab-${i}`;
    const panelId = `${groupId}-panel-${i}`;
    const active = i === 0 ? ' tabs-nav__btn--active' : '';
    html += `    <button class="tabs-nav__btn${active}" role="tab" id="${tabId}" aria-controls="${panelId}" aria-selected="${i === 0}">${iconHtml(s.icon)}${escHtml(s.title)}</button>\n`;
  });
  html += `  </div>\n`;

  sections.forEach((s, i) => {
    const tabId = `${groupId}-tab-${i}`;
    const panelId = `${groupId}-panel-${i}`;
    const hidden = i !== 0;
    const bodyMd = s.body.join('\n');
    const bodyHtml = md ? md.render(bodyMd, env ?? {}) : escHtml(bodyMd);
    const hiddenClass = hidden ? ' tabs-panel--hidden' : '';
    const hiddenAttr = hidden ? ' hidden' : '';
    html += `  <div class="tabs-panel${hiddenClass}" role="tabpanel" id="${panelId}" aria-labelledby="${tabId}"${hiddenAttr}>\n`;
    html += `${bodyHtml.split('\n').map((l) => `    ${l}`).join('\n')}\n`;
    html += `  </div>\n`;
  });

  html += `</div>\n`;
  return html;
}

// ---------------------------------------------------------------------------
// Single card renderer (shared by :::card and :::cards items)
// ---------------------------------------------------------------------------

function renderCard(title, icon, cssClass, bodyHtml) {
  const extraClass = cssClass ? ` ${escAttr(cssClass)}` : '';
  let html = `<div class="card${extraClass}">\n`;
  if (title || icon) {
    html += `  <div class="card__header">${iconHtml(icon)}<span class="card__title">${escHtml(title)}</span></div>\n`;
  }
  html += `  <div class="card__body">\n`;
  html += `${bodyHtml.split('\n').map((l) => `    ${l}`).join('\n')}\n`;
  html += `  </div>\n`;
  html += `</div>\n`;
  return html;
}

// ---------------------------------------------------------------------------
// Cards grid renderer
// ---------------------------------------------------------------------------

function renderCards(content, attrs, md, env = {}) {
  const sections = splitOnHeadings(content);
  if (!sections.length) return '<div class="cards-grid"></div>';

  const { cols } = attrs;
  const extraClass = attrs.cssClass ? ` ${escAttr(attrs.cssClass)}` : '';
  const colsStyle = cols ? ` style="grid-template-columns: repeat(${cols}, 1fr)"` : '';

  let html = `<div class="cards-grid${extraClass}"${colsStyle}>\n`;
  for (const s of sections) {
    const bodyHtml = md ? md.render(s.body.join('\n'), env) : escHtml(s.body.join('\n'));
    html += `${renderCard(s.title, s.icon, s.cssClass, bodyHtml).split('\n').map((l) => `  ${l}`).join('\n')}\n`;
  }
  html += `</div>\n`;
  return html;
}

// ---------------------------------------------------------------------------
// Single :::card block renderer
// ---------------------------------------------------------------------------

function renderSingleCard(content, attrs, md, env = {}) {
  const bodyHtml = md ? md.render(content.trim(), env) : escHtml(content.trim());
  return renderCard(attrs.title, attrs.icon, attrs.cssClass, bodyHtml);
}

// ---------------------------------------------------------------------------
// Runtime script (tabs interactivity, emitted once per page)
// ---------------------------------------------------------------------------

// One click listener on the document, so it also covers tabs that are added or
// replaced later (such as by Framework's live preview).
const TABS_RUNTIME = `
<script type="module">
(function() {
  if (window.__containerTabs) return
  window.__containerTabs = true

  function select(btn) {
    btn.closest('[role="tablist"]').querySelectorAll('[role="tab"]').forEach(b => {
      const active = b === btn
      b.setAttribute('aria-selected', String(active))
      b.classList.toggle('tabs-nav__btn--active', active)
      const panel = document.getElementById(b.getAttribute('aria-controls'))
      panel.hidden = !active
      panel.classList.toggle('tabs-panel--hidden', !active)
    })
  }

  document.addEventListener('click', event => {
    const btn = event.target.closest('.tabs-nav__btn')
    if (!btn) return
    select(btn)
    const nav = btn.closest('.tabs-nav')
    const label = btn.textContent.trim()
    document.querySelectorAll('.tabs-nav').forEach(other => {
      if (other === nav) return
      const match = Array.from(other.querySelectorAll('.tabs-nav__btn')).find(b => b.textContent.trim() === label)
      if (match) select(match)
    })
  })
})()
</script>
`;

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

export default function markdownItContainers(md) {
  const isFirst = oncePerPage();

  // Bodies are rendered with md.render(…, env), so fences nested inside them (with
  // fewer colons) are handled by the same block rules.
  const renderFence = ({ type, args }, content, env) => {
    const attrs = parseOpenerAttrs(args);
    let html = '';
    let runtime = '';

    if (type === 'tabs') {
      html = renderTabs(content, attrs, md, env);
      if (isFirst(env)) runtime = TABS_RUNTIME;
    } else if (type === 'cards') {
      html = renderCards(content, attrs, md, env);
    } else if (type === 'card') {
      html = renderSingleCard(content, attrs, md, env);
    }

    return runtime + html;
  };

  md.block.ruler.before('fence', 'container_fence', colonFenceRule(['tabs', 'cards', 'card'], renderFence), {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });
  return md;
}

export {
  parseOpenerAttrs,
  splitOnHeadings,
  renderTabs,
  renderCards,
  renderSingleCard,
};
