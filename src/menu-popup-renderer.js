'use strict';

const container = document.getElementById('menu');
let root = [];
let current = [];
let backLabel = '';

function show(path) {
  current = path;
  let items = root;
  for (const index of path) items = items[index].submenu;
  container.replaceChildren();

  if (path.length) {
    const back = document.createElement('button');
    back.type = 'button';
    back.setAttribute('role', 'menuitem');
    back.textContent = `‹  ${backLabel}`;
    back.addEventListener('click', () => show(path.slice(0, -1)));
    container.appendChild(back);
  }

  items.forEach((item, index) => {
    if (!item.visible) return;
    if (item.type === 'separator') {
      const separator = document.createElement('div');
      separator.className = 'separator';
      separator.setAttribute('role', 'separator');
      container.appendChild(separator);
      return;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = !item.enabled;
    if (item.type === 'checkbox' || item.type === 'radio') {
      button.setAttribute('role', item.type === 'radio' ? 'menuitemradio' : 'menuitemcheckbox');
      button.setAttribute('aria-checked', String(item.checked));
    } else button.setAttribute('role', 'menuitem');
    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = item.checked ? (item.type === 'radio' ? '●' : '✓') : '';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = item.label;
    button.append(mark, label);
    if (item.accelerator) {
      const shortcut = document.createElement('span');
      shortcut.className = 'shortcut';
      shortcut.textContent = item.accelerator.replace(/CommandOrControl/g, 'Ctrl').replace(/Command/g, 'Ctrl');
      button.appendChild(shortcut);
    }
    if (item.submenu) {
      const arrow = document.createElement('span');
      arrow.className = 'arrow';
      arrow.textContent = '›';
      arrow.setAttribute('aria-hidden', 'true');
      button.appendChild(arrow);
      button.setAttribute('aria-haspopup', 'menu');
      button.addEventListener('click', () => show([...path, index]));
    } else {
      button.addEventListener('click', () => window.veyloMenu.activate([...path, index]));
    }
    container.appendChild(button);
  });

  const bottom = container.lastElementChild?.getBoundingClientRect().bottom || container.getBoundingClientRect().top;
  window.veyloMenu.resize(Math.ceil(bottom - container.getBoundingClientRect().top + 18));
  container.querySelector('button:not(:disabled)')?.focus();
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (current.length) show(current.slice(0, -1));
    else window.veyloMenu.close();
    event.preventDefault();
    return;
  }
  if (event.key === 'ArrowLeft' && current.length) {
    show(current.slice(0, -1));
    event.preventDefault();
    return;
  }
  const buttons = Array.from(container.querySelectorAll('button:not(:disabled)'));
  const index = buttons.indexOf(document.activeElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    buttons[(index + direction + buttons.length) % buttons.length]?.focus();
    event.preventDefault();
  } else if (event.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup')) {
    document.activeElement.click();
    event.preventDefault();
  }
});

window.veyloMenu.onMenu((data) => {
  root = data.items;
  backLabel = data.backLabel;
  document.documentElement.lang = data.language;
  document.documentElement.dataset.veyloTheme = data.theme;
  show([]);
});
