(() => {
  "use strict";

  const HAND_SIZE = 5;
  const SOLO_ROUNDS = 5;
  const byId = id => document.getElementById(id);
  const setup = byId("setup");
  const table = byId("table");
  const stageTitle = byId("stageTitle");
  const instruction = byId("instruction");
  const cards = byId("cards");
  const form = byId("responseForm");
  const writePanel = byId("writePanel");
  const customAnswer = byId("customAnswer");
  const mainAction = byId("mainAction");
  const highlights = byId("highlights");
  const exitButton = byId("exitButton");
  const exitDialog = byId("exitDialog");
  let game;
  let selected = null;

  function shuffled(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function start(playerCount) {
    const solo = playerCount === 1;
    const supply = shuffled(responses);
    game = {
      solo,
      players: Array.from({ length: playerCount }, (_, i) => ({
        name: solo ? "你" : `玩家 ${i + 1}`,
        points: 0,
        hand: supply.splice(0, HAND_SIZE)
      })),
      supply,
      topics: shuffled(prompts).slice(0, solo ? SOLO_ROUNDS : playerCount),
      round: 0,
      results: []
    };
    setup.hidden = true;
    table.hidden = false;
    beginRound();
    render();
  }

  function beginRound() {
    game.judge = game.solo ? 0 : game.round;
    game.order = game.solo ? [0] : game.players.map((_, i) => i).filter(i => i !== game.judge);
    game.turn = 0;
    game.entries = [];
    game.phase = game.solo ? "submit" : "handoff";
  }

  function currentPlayer() {
    return game.order[game.turn];
  }

  function completedSentence(element, prompt, answer) {
    const [before, after] = prompt.split("____");
    const inserted = document.createElement("mark");
    inserted.textContent = answer;
    element.replaceChildren(before, inserted, after);
  }

  function updateChoice() {
    for (const button of cards.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", Number(button.dataset.choice) === selected);
    }
    mainAction.disabled = selected === null && !(game.phase === "submit" && customAnswer.value.trim());
  }

  function showChoices(options, prompt) {
    for (const [index, text] of options.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "answer";
      button.dataset.choice = index;
      button.setAttribute("aria-pressed", "false");
      if (prompt) completedSentence(button, prompt, text);
      else button.textContent = text;
      cards.append(button);
    }
    updateChoice();
  }

  function setStage(title, help, action) {
    stageTitle.textContent = title;
    instruction.textContent = help;
    mainAction.textContent = action;
  }

  function showScores() {
    const scores = byId("scores");
    scores.replaceChildren();
    if (game.solo) return;
    for (const player of game.players) {
      const seat = document.createElement("li");
      const score = document.createElement("strong");
      score.textContent = player.points;
      seat.append(player.name, score);
      scores.append(seat);
    }
  }

  function render() {
    const [category, prompt] = game.topics[game.round];
    const judge = game.players[game.judge];
    const finished = game.phase === "finished";
    byId("roundText").textContent = finished ? `已玩完 ${game.topics.length} 轮` :
      `第 ${game.round + 1} / ${game.topics.length} 轮${game.solo ? "" : ` · 评委 ${judge.name}`}`;
    byId("category").textContent = category;
    completedSentence(byId("promptText"), prompt, "______");
    byId("promptText").closest(".prompt").hidden = finished;
    showScores();
    exitButton.hidden = finished;

    selected = null;
    customAnswer.value = "";
    writePanel.open = false;
    writePanel.hidden = true;
    mainAction.disabled = false;
    cards.replaceChildren();
    highlights.replaceChildren();
    highlights.hidden = true;

    switch (game.phase) {
      case "handoff":
        setStage(`把手机交给${game.players[currentPlayer()].name}`, "准备好再翻开手牌。", "查看我的手牌");
        break;
      case "submit":
        setStage(game.solo ? "挑一张答卡" : `${game.players[currentPlayer()].name}出牌`,
          "选手牌，或自己写一句填进空白。", "确认出牌");
        writePanel.hidden = false;
        showChoices(game.players[currentPlayer()].hand);
        break;
      case "judge-handoff":
        setStage(`把手机交给评委 ${judge.name}`, "大家已经出完牌，答案会打乱后一起公布。", "翻开所有答卡");
        break;
      case "judge":
        setStage(game.solo ? "你最喜欢哪句？" : `${judge.name}选出最佳答案`,
          game.solo ? "你的答案和两张随机答卡都在这里。" : "选出本轮最离谱的一句。", "选为本轮金句");
        showChoices(game.entries.map(entry => entry.answer), prompt);
        break;
      case "result": {
        const result = game.results.at(-1);
        const finalRound = game.round === game.topics.length - 1;
        setStage(result.author ? `${result.author}拿下这一轮` : "本轮金句",
          result.author ? "+1 分" : "已收进本局金句。", finalRound ? "查看本局金句" : "下一轮");
        showHighlights([result]);
        break;
      }
      case "finished": {
        const best = Math.max(...game.players.map(player => player.points));
        const winners = game.players.filter(player => player.points === best).map(player => player.name);
        const outcome = winners.length > 1 ? `并列获胜，各得 ${best} 分。` : `获胜，得 ${best} 分。`;
        setStage("本局金句", game.solo ? "你选出的五条提案都在这里。" : winners.join("、") + outcome, "再开一局");
        showHighlights(game.results);
        break;
      }
    }
    stageTitle.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function showHighlights(results) {
    for (const result of results) {
      const entry = document.createElement("li");
      completedSentence(entry, result.prompt, result.answer);
      if (result.author && game.phase === "finished") {
        const credit = document.createElement("small");
        credit.textContent = result.author;
        entry.append(credit);
      }
      highlights.append(entry);
    }
    highlights.hidden = false;
  }

  function submitAnswer() {
    const player = currentPlayer();
    const hand = game.players[player].hand;
    const answer = selected === null ? customAnswer.value.trim() : hand[selected];
    if (!answer) return;
    if (selected !== null) hand[selected] = game.supply.pop();
    game.entries.push({ answer, player });
    game.turn += 1;
    if (game.solo) {
      game.entries.push({ answer: game.supply.pop() }, { answer: game.supply.pop() });
      game.entries = shuffled(game.entries);
      game.phase = "judge";
    } else if (game.turn < game.order.length) {
      game.phase = "handoff";
    } else {
      game.entries = shuffled(game.entries);
      game.phase = "judge-handoff";
    }
    render();
  }

  function pickWinner() {
    const entry = game.entries[selected];
    const result = { answer: entry.answer, prompt: game.topics[game.round][1] };
    if (!game.solo) {
      const winner = game.players[entry.player];
      winner.points += 1;
      result.author = winner.name;
    }
    game.results.push(result);
    game.phase = "result";
  }

  function backToSetup() {
    game = undefined;
    table.hidden = true;
    exitButton.hidden = true;
    setup.hidden = false;
    cards.replaceChildren();
    highlights.replaceChildren();
    customAnswer.value = "";
    byId("title").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  cards.addEventListener("click", event => {
    const card = event.target.closest("button[data-choice]");
    if (!card) return;
    selected = Number(card.dataset.choice);
    writePanel.open = false;
    customAnswer.value = "";
    updateChoice();
  });
  customAnswer.addEventListener("input", () => {
    selected = null;
    updateChoice();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (mainAction.disabled) return;
    switch (game.phase) {
      case "handoff":
        game.phase = "submit";
        break;
      case "submit":
        submitAnswer();
        return;
      case "judge-handoff":
        game.phase = "judge";
        break;
      case "judge":
        pickWinner();
        break;
      case "result":
        if (game.round + 1 === game.topics.length) game.phase = "finished";
        else {
          game.round += 1;
          beginRound();
        }
        break;
      case "finished":
        backToSetup();
        return;
    }
    render();
  });
  byId("soloButton").addEventListener("click", () => start(1));
  byId("groupButton").addEventListener("click", () => start(Number(byId("seats").value)));
  exitButton.addEventListener("click", () => {
    exitDialog.returnValue = "";
    exitDialog.showModal();
  });
  exitDialog.addEventListener("close", () => {
    if (exitDialog.returnValue === "exit") backToSetup();
  });
})();
