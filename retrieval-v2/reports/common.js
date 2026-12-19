// Small helpers for all pages. Text from emails and models only ever goes through textContent.
const $ = id => document.getElementById(id);
function el(tag, parent, text, className){
  const child = document.createElement(tag);
  if(text !== undefined && text !== null) child.textContent = text;
  if(className) child.className = className;
  parent?.append(child);
  return child;
}
function link(parent, text, href, className){
  const a = el('a', parent, text, className);
  a.href = href;
  return a;
}
const num = n => n === null || n === undefined ? 'not measured' : Number(n).toLocaleString('en-US', {maximumFractionDigits: n < 100 ? 1 : 0});
const secs = n => n === null || n === undefined ? 'not measured' : n.toFixed(1) + ' s';
const share = (n, of) => of ? n + '/' + of : 'none';
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const words = text => String(text).replaceAll('_', ' ');
/** Email and model text can be Hebrew or English. */
const auto = element => { element.dir = 'auto'; return element; };

const modes = {
  live: ['Live', 'Asked by this version with a real model.'],
  'same-model': ['Live, same model', "Roy's code, run again for this report with the model of V2."],
  rules: ['Rules, no model', 'The rules of the first version, run again for this report. They need no model.'],
  historical: ['Saved run', 'Saved by its author with another model. Not repeated here.'],
  scripted: ['Scripted, no model', 'Real tools in a fixed order. Says nothing about the choices of a model.']
};
function modeTag(parent, mode){
  const tag = el('span', parent, modes[mode][0], 'mode ' + mode);
  tag.title = modes[mode][1];
  return tag;
}
const graphLink = id => 'graph.html#' + encodeURIComponent(id);
const answerLink = key => 'investigation.html#' + encodeURIComponent(key);
/** Links to a message in the graph. Messages of changed copies are not in the graph, so those stay plain. */
function chips(parent, ids, kind, original = true){
  for(const id of ids){
    if(original && !id.includes(' or ')) link(parent, id, graphLink(id), 'chip' + (kind ? ' ' + kind : ''));
    else el('span', parent, id, 'chip' + (kind ? ' ' + kind : ''));
    parent.append(' ');
  }
  if(!ids.length) el('span', parent, 'none', 'muted');
}
function verdict(parent, row){
  if(row.outage) return el('span', parent, '– no model', 'muted');
  return el('span', parent, row.correct ? '✓ correct' : '✗ wrong', row.correct ? 'ok' : 'fail');
}
function options(select, list, all){
  if(all) select.add(new Option(all, ''));
  for(const [value, text] of list) select.add(new Option(text, value));
}
function stat(parent, value, caption){
  const block = el('div', parent);
  el('strong', block, value);
  el('span', block, caption);
}
/** A tooltip that also works with the keyboard, because the marks can be focused. */
const tip = el('div', null, '', 'tip');
tip.setAttribute('role', 'status');
document.addEventListener('DOMContentLoaded', () => document.body.append(tip));
function hover(mark, lines){
  const show = event => {
    tip.replaceChildren();
    for(const line of lines) el('div', tip, line);
    tip.style.display = 'block';
    const box = mark.getBoundingClientRect();
    const x = event.clientX || box.right, y = event.clientY || box.top;
    tip.style.left = Math.min(x + 14, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = Math.max(8, Math.min(y + 14, innerHeight - tip.offsetHeight - 8)) + 'px';
  };
  const hide = () => tip.style.display = 'none';
  mark.addEventListener('mousemove', show);
  mark.addEventListener('mouseleave', hide);
  mark.addEventListener('focus', show);
  mark.addEventListener('blur', hide);
}
function svg(tag, attributes, parent, text){
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for(const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if(text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}
