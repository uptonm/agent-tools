const search = document.querySelector(".connector-search input");
const rows = [...document.querySelectorAll("[data-search]")];
const groups = [...document.querySelectorAll("[data-search-group]")].reverse();
const status = document.getElementById("search-status");

function filter() {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const row of rows) {
    const words = row.dataset.search.toLowerCase();
    row.hidden = !terms.every((term) => words.includes(term));
    total += Number(!row.hidden);
  }
  for (const group of groups) {
    group.hidden = !group.querySelector("[data-search]:not([hidden])");
  }
  document.querySelector(".no-results").hidden = total > 0;
  status.textContent = terms.length
    ? `${total} matching ${total === 1 ? "result" : "results"}`
    : "";
}

search.addEventListener("input", filter);
document.addEventListener("keydown", (event) => {
  const editing =
    event.target instanceof Element &&
    event.target.closest("input, textarea, select, [contenteditable]");
  if (
    event.key === "/" &&
    !event.defaultPrevented &&
    !editing &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    event.preventDefault();
    search.focus();
  }
});
