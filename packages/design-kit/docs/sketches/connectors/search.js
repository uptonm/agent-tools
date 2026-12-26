const search = document.querySelector(".connector-search input");
const rows = [...document.querySelectorAll("[data-search]")];
const groups = [...document.querySelectorAll("[data-search-group]")].reverse();
const waiting = document.querySelector(".home details");
const status = document.getElementById("search-status");
let manuallyOpen;

function filter() {
  const query = search.value.trim().toLowerCase();
  let total = 0;
  for (const row of rows) {
    row.hidden = !row.dataset.search.toLowerCase().includes(query);
    total += Number(!row.hidden);
  }
  for (const group of groups) {
    group.hidden = !group.querySelector("[data-search]:not([hidden])");
  }
  if (query) {
    manuallyOpen ??= waiting.open;
    waiting.open = rows.some((row) => waiting.contains(row) && !row.hidden);
  } else if (manuallyOpen !== undefined) {
    waiting.open = manuallyOpen;
    manuallyOpen = undefined;
  }
  document.querySelector(".no-results").hidden = total > 0;
  status.textContent = query
    ? `${total} matching ${total === 1 ? "connector" : "connectors"}`
    : "";
}

search.addEventListener("input", filter);
document.addEventListener("keydown", (event) => {
  const editing =
    event.target instanceof Element &&
    event.target.closest("input, textarea, [contenteditable]");
  if (
    event.key === "/" &&
    !editing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    event.preventDefault();
    search.focus();
  }
});
