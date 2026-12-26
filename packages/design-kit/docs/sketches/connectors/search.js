const search = document.querySelector(".connector-search input");
const groups = Array.from(document.querySelectorAll(".group"), (element) => ({
  element,
  rows: [...element.querySelectorAll("[data-search]")],
}));
const home = document.querySelector(".home-connection");
const noResults = document.querySelector(".no-results");
const status = document.getElementById("search-status");

function filter() {
  const query = search.value.trim().toLowerCase();
  let total = 0;
  for (const { element, rows } of groups) {
    const matches = rows.filter((row) => {
      row.hidden = !row.dataset.search.toLowerCase().includes(query);
      return !row.hidden;
    });
    element.hidden = matches.length === 0;
    total += matches.length;
  }
  home.hidden = document.querySelector(".group.local").hidden;
  noResults.hidden = total > 0;
  status.textContent = query
    ? `${total} matching ${total === 1 ? "connector" : "connectors"}`
    : "";
}

search.addEventListener("input", filter);
document.addEventListener("keydown", (event) => {
  const editing = event.target.closest("input, textarea, [contenteditable]");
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
filter();
