/**
 * 考点突击 · 游戏主逻辑
 * 纯原生 JS，无构建、无外部依赖，可直接托管在 GitHub Pages。
 */
(function () {
  "use strict";

  const CONFIG = {
    timeLimit: 15,
    lives: 3,
    baseScore: 100,
    timeBonusUnit: 5,
    comboBonusUnit: 20,
    feedbackDelay: 1400,
    storageKey: "kaoyan-quiz-best",
  };

  const el = {
    score: document.getElementById("score"),
    combo: document.getElementById("combo"),
    lives: document.getElementById("lives"),
    timerFill: document.getElementById("timer-fill"),
    subject: document.getElementById("subject"),
    question: document.getElementById("question"),
    options: document.getElementById("options"),
    feedback: document.getElementById("feedback"),
    soundToggle: document.getElementById("sound-toggle"),
    startScreen: document.getElementById("start-screen"),
    resultScreen: document.getElementById("result-screen"),
    startBtn: document.getElementById("start-btn"),
    restartBtn: document.getElementById("restart-btn"),
    bestScore: document.getElementById("best-score"),
    resultScore: document.getElementById("result-score"),
    resultCorrect: document.getElementById("result-correct"),
    resultRate: document.getElementById("result-rate"),
    resultCombo: document.getElementById("result-combo"),
    resultTitle: document.getElementById("result-title"),
    resultEyebrow: document.getElementById("result-eyebrow"),
    resultBestLine: document.getElementById("result-best-line"),
    stage: document.querySelector(".stage"),
  };

  const state = {
    deck: [],
    cursor: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    lives: CONFIG.lives,
    correct: 0,
    answered: 0,
    timeLeft: 0,
    timer: null,
    locked: true,
    playing: false,
    sound: true,
    best: 0,
  };

  let audioCtx = null;

  // ---------- 音效：用 Web Audio 现场合成，不需要任何音频文件 ----------
  function tone(freq, duration, type, volume, delay) {
    if (!state.sound) return;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === "suspended") audioCtx.resume();
      const start = audioCtx.currentTime + (delay || 0);
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume || 0.06, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    } catch (error) {
      /* 浏览器不支持时静默降级，不影响游戏 */
    }
  }

  const sfx = {
    correct: function () {
      tone(660, 0.12, "sine", 0.07, 0);
      tone(990, 0.16, "sine", 0.06, 0.09);
    },
    wrong: function () {
      tone(220, 0.16, "square", 0.05, 0);
      tone(150, 0.22, "square", 0.04, 0.1);
    },
    tick: function () {
      tone(880, 0.05, "triangle", 0.03, 0);
    },
    over: function () {
      tone(420, 0.2, "sine", 0.06, 0);
      tone(300, 0.24, "sine", 0.06, 0.16);
      tone(200, 0.4, "sine", 0.05, 0.34);
    },
    win: function () {
      tone(523, 0.14, "sine", 0.06, 0);
      tone(659, 0.14, "sine", 0.06, 0.12);
      tone(784, 0.26, "sine", 0.06, 0.24);
    },
  };

  // ---------- 工具 ----------
  function shuffle(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  function loadBest() {
    try {
      state.best = parseInt(localStorage.getItem(CONFIG.storageKey) || "0", 10) || 0;
    } catch (error) {
      state.best = 0;
    }
    el.bestScore.textContent = String(state.best);
  }

  function saveBest() {
    if (state.score <= state.best) return false;
    state.best = state.score;
    try {
      localStorage.setItem(CONFIG.storageKey, String(state.best));
    } catch (error) {
      /* 隐私模式下写入失败，忽略即可 */
    }
    el.bestScore.textContent = String(state.best);
    return true;
  }

  function renderHud() {
    el.score.textContent = String(state.score);
    el.combo.textContent = String(state.combo);
    el.lives.textContent = "♥".repeat(Math.max(0, state.lives)) || "—";
    el.lives.classList.toggle("pop", false);
  }

  function updateTimerBar() {
    const ratio = Math.max(0, state.timeLeft / CONFIG.timeLimit);
    el.timerFill.style.width = (ratio * 100).toFixed(1) + "%";
    el.timerFill.classList.toggle("warn", ratio <= 0.35);
  }

  // ---------- 流程 ----------
  function startGame() {
    state.deck = shuffle(window.QUESTION_BANK);
    state.cursor = 0;
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.lives = CONFIG.lives;
    state.correct = 0;
    state.answered = 0;
    state.playing = true;
    state.locked = false;

    el.startScreen.classList.add("hidden");
    el.resultScreen.classList.add("hidden");
    el.feedback.textContent = "";
    el.feedback.className = "feedback";
    renderHud();
    nextQuestion();
  }

  function nextQuestion() {
    stopTimer();

    if (state.cursor >= state.deck.length) {
      endGame(true);
      return;
    }

    const item = state.deck[state.cursor];
    state.cursor += 1;
    state.locked = false;

    el.subject.textContent = item.subject;
    el.question.textContent = item.q;
    el.feedback.textContent = "";
    el.feedback.className = "feedback";

    el.options.innerHTML = "";
    item.options.forEach(function (text, index) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "option";
      button.dataset.index = String(index);
      button.innerHTML =
        '<span class="key">' + (index + 1) + "</span><span>" + escapeHtml(text) + "</span>";
      button.addEventListener("click", function () {
        choose(index);
      });
      el.options.appendChild(button);
    });

    startTimer();
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function startTimer() {
    state.timeLeft = CONFIG.timeLimit;
    updateTimerBar();
    state.timer = window.setInterval(function () {
      state.timeLeft = Math.max(0, state.timeLeft - 0.1);
      updateTimerBar();
      if (state.timeLeft <= 3 && Math.abs(state.timeLeft - Math.round(state.timeLeft)) < 0.06) {
        sfx.tick();
      }
      if (state.timeLeft <= 0) {
        stopTimer();
        choose(-1);
      }
    }, 100);
  }

  function stopTimer() {
    if (state.timer) {
      window.clearInterval(state.timer);
      state.timer = null;
    }
  }

  function choose(index) {
    if (state.locked || !state.playing) return;
    state.locked = true;
    stopTimer();

    const item = state.deck[state.cursor - 1];
    const isTimeout = index < 0;
    const isRight = !isTimeout && index === item.answer;
    const buttons = el.options.querySelectorAll(".option");

    buttons.forEach(function (button) {
      button.disabled = true;
      const buttonIndex = Number(button.dataset.index);
      if (buttonIndex === item.answer) button.classList.add("correct");
      if (!isRight && buttonIndex === index) button.classList.add("wrong");
    });

    state.answered += 1;

    if (isRight) {
      const timeBonus = Math.ceil(state.timeLeft) * CONFIG.timeBonusUnit;
      const comboBonus = state.combo * CONFIG.comboBonusUnit;
      const gained = CONFIG.baseScore + timeBonus + comboBonus;

      state.score += gained;
      state.correct += 1;
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      sfx.correct();

      const comboText = state.combo >= 2 ? "　连击 ×" + state.combo : "";
      el.feedback.className = "feedback good";
      el.feedback.innerHTML =
        "<strong>答对了 +" +
        gained +
        comboText +
        "</strong>" +
        escapeHtml(item.explain);
      el.score.classList.add("pop");
      window.setTimeout(function () {
        el.score.classList.remove("pop");
      }, 320);
    } else {
      state.lives -= 1;
      state.combo = 0;
      sfx.wrong();

      el.feedback.className = "feedback bad";
      el.feedback.innerHTML =
        "<strong>" +
        (isTimeout ? "超时了" : "答错了") +
        "　正确答案：" +
        escapeHtml(item.options[item.answer]) +
        "</strong>" +
        escapeHtml(item.explain);
      el.stage.classList.add("shake");
      window.setTimeout(function () {
        el.stage.classList.remove("shake");
      }, 340);
    }

    renderHud();

    if (state.lives <= 0) {
      window.setTimeout(function () {
        endGame(false);
      }, CONFIG.feedbackDelay);
      return;
    }

    window.setTimeout(function () {
      if (state.playing) nextQuestion();
    }, CONFIG.feedbackDelay);
  }

  function endGame(cleared) {
    state.playing = false;
    state.locked = true;
    stopTimer();
    el.timerFill.style.width = "0%";

    const rate = state.answered ? Math.round((state.correct / state.answered) * 100) : 0;
    const isNewBest = saveBest();

    el.resultEyebrow.textContent = cleared ? "题库通关" : "生命耗尽";
    el.resultTitle.textContent = cleared ? "全部答完，厉害" : "再来一局？";
    el.resultScore.textContent = String(state.score);
    el.resultCorrect.textContent = state.correct + " / " + state.answered;
    el.resultRate.textContent = rate + "%";
    el.resultCombo.textContent = String(state.maxCombo);

    el.resultBestLine.innerHTML = isNewBest
      ? "新纪录！历史最高分 <strong>" + state.best + "</strong>"
      : "历史最高分 <strong>" + state.best + "</strong>";

    el.resultScreen.classList.remove("hidden");
    if (cleared) sfx.win();
    else sfx.over();
  }

  function toggleSound() {
    state.sound = !state.sound;
    el.soundToggle.classList.toggle("muted", !state.sound);
    el.soundToggle.setAttribute("aria-label", state.sound ? "关闭音效" : "开启音效");
    if (state.sound) sfx.tick();
  }

  // ---------- 事件绑定 ----------
  el.startBtn.addEventListener("click", startGame);
  el.restartBtn.addEventListener("click", startGame);
  el.soundToggle.addEventListener("click", toggleSound);

  document.addEventListener("keydown", function (event) {
    const key = event.key;

    if (key === "Enter" || key === " ") {
      if (!state.playing) {
        event.preventDefault();
        startGame();
      }
      return;
    }

    if (!state.playing || state.locked) return;
    if (key >= "1" && key <= "4") {
      event.preventDefault();
      choose(Number(key) - 1);
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden && state.playing) {
      stopTimer();
      state.locked = true;
      state.lives = 0;
      endGame(false);
    }
  });

  loadBest();
  renderHud();
  updateTimerBar();
})();
