(() => {
  if (window.__quizifyContentInitialized) return;
  window.__quizifyContentInitialized = true;

  let currentQuiz = null;
  let currentIndex = 0;
  let answers = [];
  let answered = false;
  let host = null;

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "QUIZIFY_SHOW_QUIZ") {
      openQuiz(message.quiz);
    }
  });

  function openQuiz(quiz) {
    if (!quiz || !Array.isArray(quiz.questions)) return;
    currentQuiz = quiz;
    currentIndex = 0;
    answers = new Array(quiz.questions.length).fill(null);
    answered = false;

    if (host) host.remove();
    host = document.createElement("div");
    host.id = "quizify-root";
    host.style.cssText = "all:initial; position:fixed; z-index:2147483647; inset:0;";
    document.documentElement.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        * { box-sizing:border-box; }
        .backdrop { position:fixed; inset:0; background:rgba(12,15,28,.55); display:flex; align-items:center; justify-content:center; padding:18px; font:14px/1.5 Arial,sans-serif; color:#202431; }
        .panel { width:min(620px,100%); max-height:90vh; overflow:auto; background:#fff; border-radius:18px; box-shadow:0 20px 70px #0005; padding:24px; }
        .top { display:flex; justify-content:space-between; gap:15px; align-items:flex-start; }
        h2 { margin:0 0 5px; font-size:21px; }
        .muted { color:#73798b; font-size:12px; }
        .close { border:0; background:#f0f1f7; border-radius:9px; padding:7px 11px; cursor:pointer; }
        .progress { height:6px; background:#ececf4; border-radius:8px; margin:18px 0; overflow:hidden; }
        .bar { height:100%; background:#6658e8; transition:width .2s; }
        .question { font-size:17px; font-weight:700; margin:16px 0; }
        .option { display:block; width:100%; text-align:left; padding:12px 14px; margin:8px 0; border:1px solid #e0e2ec; border-radius:10px; background:#fff; color:#25293a; cursor:pointer; font:inherit; }
        .option:hover:not(:disabled) { border-color:#8a80ef; background:#f8f7ff; }
        .option:disabled { cursor:default; opacity:1; }
        .correct { border-color:#26965d!important; background:#eaf8f0!important; }
        .wrong { border-color:#d64a55!important; background:#fff0f1!important; }
        .explanation { margin-top:14px; padding:12px; border-radius:10px; background:#f1f2f8; }
        .footer { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-top:20px; }
        .primary { border:0; border-radius:9px; padding:11px 17px; color:white; background:#6658e8; font-weight:700; cursor:pointer; }
        .primary:disabled { opacity:.45; cursor:default; }
        .score { font-size:22px; font-weight:700; margin:16px 0; }
        @media(max-width:480px) { .panel { padding:18px; } .backdrop { padding:9px; } }
      </style>
      <div class="backdrop">
        <section class="panel" role="dialog" aria-modal="true" aria-label="Тест Quizify">
          <div class="top">
            <div><h2 class="title"></h2><div class="muted counter"></div></div>
            <button class="close" aria-label="Закрыть">✕</button>
          </div>
          <div class="progress"><div class="bar"></div></div>
          <div class="content"></div>
          <div class="footer"><span class="muted score-inline"></span><button class="primary next" disabled>Ответить</button></div>
        </section>
      </div>`;

    shadow.querySelector(".close").addEventListener("click", closeQuiz);
    shadow.querySelector(".backdrop").addEventListener("click", event => {
      if (event.target.classList.contains("backdrop")) closeQuiz();
    });
    shadow.querySelector(".next").addEventListener("click", nextQuestion);
    renderQuestion();
  }

  function renderQuestion() {
    const shadow = host.shadowRoot;
    const question = currentQuiz.questions[currentIndex];
    answered = false;
    shadow.querySelector(".title").textContent = currentQuiz.title || "Тест Quizify";
    shadow.querySelector(".counter").textContent = `Вопрос ${currentIndex + 1} из ${currentQuiz.questions.length}`;
    shadow.querySelector(".bar").style.width = `${(currentIndex / currentQuiz.questions.length) * 100}%`;
    shadow.querySelector(".content").innerHTML = "";
    shadow.querySelector(".score-inline").textContent = "";

    const prompt = document.createElement("div");
    prompt.className = "question";
    prompt.textContent = question.question;
    shadow.querySelector(".content").appendChild(prompt);

    question.options.forEach((option, index) => {
      const button = document.createElement("button");
      button.className = "option";
      button.textContent = `${String.fromCharCode(65 + index)}. ${option}`;
      button.addEventListener("click", () => chooseAnswer(index));
      shadow.querySelector(".content").appendChild(button);
    });

    const next = shadow.querySelector(".next");
    next.disabled = true;
    next.textContent = "Ответить";
  }

  function chooseAnswer(index) {
    if (answered) return;
    answered = true;
    answers[currentIndex] = index;
    const question = currentQuiz.questions[currentIndex];
    const buttons = [...host.shadowRoot.querySelectorAll(".option")];

    buttons.forEach((button, optionIndex) => {
      button.disabled = true;
      if (optionIndex === question.correctAnswer) button.classList.add("correct");
      else if (optionIndex === index) button.classList.add("wrong");
    });

    const explanation = document.createElement("div");
    explanation.className = "explanation";
    explanation.textContent = `${index === question.correctAnswer ? "Верно! " : "Неверно. "}${question.explanation}`;
    host.shadowRoot.querySelector(".content").appendChild(explanation);

    const next = host.shadowRoot.querySelector(".next");
    next.disabled = false;
    next.textContent = currentIndex === currentQuiz.questions.length - 1 ? "Результат" : "Следующий вопрос";
  }

  function nextQuestion() {
    if (!answered) return;
    if (currentIndex < currentQuiz.questions.length - 1) {
      currentIndex += 1;
      renderQuestion();
    } else {
      renderResult();
    }
  }

  function renderResult() {
    const shadow = host.shadowRoot;
    const correct = answers.reduce((sum, answer, index) =>
      sum + (answer === currentQuiz.questions[index].correctAnswer ? 1 : 0), 0);
    shadow.querySelector(".counter").textContent = "Тест завершён";
    shadow.querySelector(".bar").style.width = "100%";
    shadow.querySelector(".content").innerHTML = "";
    const result = document.createElement("div");
    result.className = "score";
    result.textContent = `Правильных ответов: ${correct} из ${currentQuiz.questions.length}`;
    shadow.querySelector(".content").appendChild(result);
    const detail = document.createElement("p");
    detail.className = "muted";
    detail.textContent = correct === currentQuiz.questions.length
      ? "Отличный результат!"
      : "Можно пройти тест ещё раз и закрепить материал.";
    shadow.querySelector(".content").appendChild(detail);
    shadow.querySelector(".score-inline").textContent = "";
    const next = shadow.querySelector(".next");
    next.disabled = false;
    next.textContent = "Пройти ещё раз";
    next.onclick = () => {
      currentIndex = 0;
      answers = new Array(currentQuiz.questions.length).fill(null);
      renderQuestion();
      next.onclick = null;
    };
  }

  function closeQuiz() {
    host?.remove();
    host = null;
  }
})();