(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Tiny static-greek starfield generator
  function seedStars() {
    const g = $(".stars");
    if (!g) return;
    const svgNS = "http://www.w3.org/2000/svg";
    const count = 90;
    let frag = "";
    for (let i = 0; i < count; i++) {
      const cx = (Math.random() * 1440).toFixed(1);
      const cy = (Math.random() * 900).toFixed(1);
      const r = (Math.random() * 1.3 + 0.3).toFixed(2);
      const delay = (Math.random() * 6).toFixed(2);
      frag += `<circle class="star" cx="${cx}" cy="${cy}" r="${r}" style="animation-delay:${delay}s"></circle>`;
    }
    g.innerHTML = frag;
  }

  // Tokenize a string into lowercase words for matching
  function tokens(str) {
    return (str || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  // Score how well a question matches a query (higher is better)
  function scoreEntry(entry, query) {
    if (!query) return 0;
    const qTokens = tokens(query);
    if (!qTokens.length) return 0;
    const haystack = (
      entry.question +
      " " +
      entry.category +
      " " +
      (entry.tags || []).join(" ") +
      " " +
      entry.answer +
      " " +
      entry.explanation
    ).toLowerCase();
    let score = 0;
    for (const t of qTokens) {
      if (entry.question.toLowerCase().includes(t)) score += 5;
      if (haystack.includes(t)) score += 1;
    }
    // Bonus for full query substring match in the question
    if (entry.question.toLowerCase().includes(query.toLowerCase())) score += 8;
    return score;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[c]);
  }

  function highlight(text, query) {
    const esc = escapeHtml(text);
    if (!query) return esc;
    const qTokens = tokens(query).filter((t) => t.length > 2);
    if (!qTokens.length) return esc;
    let out = esc;
    for (const t of qTokens) {
      const re = new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
      out = out.replace(re, "<mark>$1</mark>");
    }
    return out;
  }

  // State
  let DATA = null;
  let activeFilter = "All";
  let currentQuery = "";

  // DOM refs
  const form = $("#search-form");
  const input = $("#search-input");
  const chipsEl = $("#chips");
  const entriesEl = $("#entries");
  const filtersEl = $("#filters");
  const emptyEl = $("#empty-state");
  const suggestionsEl = $("#suggestions");
  const answerCard = $("#answer-card");
  const answerClose = $("#answer-close");
  const answerCategory = $("#answer-category");
  const answerQuestion = $("#answer-question");
  const answerText = $("#answer-text");
  const answerExplanation = $("#answer-explanation");
  const answerTags = $("#answer-tags");
  const statCount = $("#stat-count");
  const statFields = $("#stat-fields");
  const yearEl = $("#year");

  function renderChips(sample) {
    chipsEl.innerHTML = "";
    for (const q of sample) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.className = "chip";
      btn.type = "button";
      btn.textContent = q;
      btn.addEventListener("click", () => {
        input.value = q;
        currentQuery = q;
        performSearch();
        revealAnswerByQuestion(q);
      });
      li.appendChild(btn);
      chipsEl.appendChild(li);
    }
  }

  function renderFilters(categories) {
    filtersEl.innerHTML = "";
    const all = ["All", ...categories];
    for (const cat of all) {
      const btn = document.createElement("button");
      btn.className = "filter";
      btn.textContent = cat;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", cat === activeFilter ? "true" : "false");
      btn.addEventListener("click", () => {
        activeFilter = cat;
        $$(".filter").forEach((f) =>
          f.setAttribute("aria-selected", f.textContent === cat ? "true" : "false")
        );
        renderEntries();
      });
      filtersEl.appendChild(btn);
    }
  }

  function visibleEntries() {
    if (!DATA) return [];
    let list = DATA.questions;
    if (activeFilter !== "All") {
      list = list.filter((e) => e.category === activeFilter);
    }
    if (currentQuery) {
      list = list
        .map((e) => ({ e, s: scoreEntry(e, currentQuery) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.e);
    }
    return list;
  }

  function renderEntries() {
    const list = visibleEntries();
    entriesEl.innerHTML = "";
    if (!list.length) {
      emptyEl.hidden = false;
      entriesEl.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    entriesEl.hidden = false;
    list.forEach((entry, i) => {
      const li = document.createElement("li");
      li.className = "entry";
      li.style.animationDelay = Math.min(i * 25, 400) + "ms";
      li.tabIndex = 0;
      li.setAttribute("role", "button");
      li.setAttribute("aria-label", entry.question);
      li.innerHTML = `
        <span class="entry-cat">${escapeHtml(entry.category)}</span>
        <p class="entry-q">${highlight(entry.question, currentQuery)}</p>
        <p class="entry-tags">${(entry.tags || []).slice(0, 3).map(escapeHtml).join(" · ")}</p>
      `;
      const open = () => revealAnswer(entry);
      li.addEventListener("click", open);
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
      entriesEl.appendChild(li);
    });
  }

  function revealAnswerByQuestion(questionText) {
    if (!DATA) return;
    const match = DATA.questions.find(
      (e) => e.question.toLowerCase() === questionText.toLowerCase()
    );
    if (match) revealAnswer(match);
  }

  function revealAnswer(entry) {
    answerCategory.textContent = entry.category;
    answerQuestion.textContent = entry.question;
    answerText.textContent = entry.answer;
    answerExplanation.textContent = entry.explanation;
    answerTags.innerHTML = "";
    for (const t of entry.tags || []) {
      const li = document.createElement("li");
      li.textContent = "#" + t;
      answerTags.appendChild(li);
    }
    answerCard.hidden = false;
    // Restart entrance animation
    const inner = $(".answer-inner");
    if (inner) {
      inner.style.animation = "none";
      void inner.offsetWidth;
      inner.style.animation = "";
    }
    answerCard.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function hideAnswer() {
    answerCard.hidden = true;
  }

  function performSearch() {
    currentQuery = input.value.trim();
    renderEntries();
    // Inline suggestions (best few matches)
    if (!currentQuery) {
      suggestionsEl.innerHTML = "";
      return;
    }
    const matches = DATA.questions
      .map((e) => ({ e, s: scoreEntry(e, currentQuery) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 3);
    suggestionsEl.innerHTML = matches
      .map(
        (m) =>
          `<div class="suggestion">${highlight(m.e.question, currentQuery)} <span style="color:var(--ink-fainter)">· ${escapeHtml(m.e.category)}</span></div>`
      )
      .join("");
  }

  function init(data) {
    DATA = data;
    statCount.textContent = String(data.questions.length);
    statFields.textContent = String(new Set(data.questions.map((e) => e.category)).size);
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    // Curated starter questions
    const starters = [
      "Why is the sky blue during the day but orange at sunset?",
      "What actually is a black hole, and where does everything go?",
      "How do trees lift water a hundred meters into the air?",
      "Why does time slow down near a black hole?",
    ];
    renderChips(starters);

    const categories = data.meta.categories || Array.from(new Set(data.questions.map((e) => e.category)));
    renderFilters(categories);
    renderEntries();

    // Search interactions
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      performSearch();
      const list = visibleEntries();
      if (list.length) {
        revealAnswer(list[0]);
      } else {
        answerCard.hidden = true;
      }
    });
    input.addEventListener("input", () => {
      performSearch();
    });

    answerClose.addEventListener("click", hideAnswer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") hideAnswer();
    });
  }

  async function load() {
    seedStars();
    try {
      const res = await fetch("questions.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("Failed to load questions: " + res.status);
      const data = await res.json();
      init(data);
    } catch (err) {
      entriesEl.innerHTML = "";
      emptyEl.hidden = false;
      emptyEl.innerHTML =
        "The field notebook could not be opened.<br/>" + escapeHtml(err.message);
      if (statCount) statCount.textContent = "—";
      if (statFields) statFields.textContent = "—";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load);
  } else {
    load();
  }
})();
