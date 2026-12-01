(() => {
  const forehead = document.getElementById("forehead");
  const game = document.getElementById("tic-tac-toe");
  const board = game.querySelector(".forehead-game-board");
  const status = game.querySelector(".forehead-game-status");
  const winningLines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  const squares = Array(9).fill("");
  const buttons = squares.map((_, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.addEventListener("click", () => play(index));
    board.append(button);
    return button;
  });
  let previousTap = -Infinity;
  let finished = false;

  function getWinningLine(mark) {
    return winningLines.find((line) => line.every((index) => squares[index] === mark));
  }

  function showWinningLine([first, middle, last]) {
    const column = (index) => index % 3;
    const row = (index) => Math.floor(index / 3);
    const dx = column(last) - column(first);
    const dy = row(last) - row(first);

    board.style.setProperty("--win-x", `${(column(middle) + 0.5) * 100 / 3}%`);
    board.style.setProperty("--win-y", `${(row(middle) + 0.5) * 100 / 3}%`);
    board.style.setProperty("--win-angle", `${Math.atan2(dy, dx)}rad`);
    board.style.setProperty("--win-length", `${Math.hypot(dx, dy) * 40}%`);
    board.dataset.winner = squares[middle];
  }

  function render() {
    buttons.forEach((button, index) => {
      const mark = squares[index];
      const row = Math.floor(index / 3) + 1;
      const column = index % 3 + 1;
      button.textContent = mark;
      button.dataset.mark = mark;
      button.setAttribute("aria-label", `Row ${row}, column ${column}: ${mark || "empty"}`);
      button.setAttribute("aria-disabled", String(finished || Boolean(mark)));
    });
  }

  function finish(message, winningLine) {
    finished = true;
    render();
    if (winningLine) showWinningLine(winningLine);
    status.textContent = message;
    window.setTimeout(() => {
      const restoreFocus = game.contains(document.activeElement);
      game.hidden = true;
      delete board.dataset.winner;
      forehead.setAttribute("aria-expanded", "false");
      if (restoreFocus) forehead.focus();
    }, 2000);
  }

  function findWinningMove(emptySquares, mark) {
    return emptySquares.find((index) => winningLines.some((line) =>
      line.includes(index) && line.every((square) => square === index || squares[square] === mark)
    ));
  }

  function play(index) {
    if (game.hidden || finished || squares[index]) return;

    squares[index] = "X";
    const playerWin = getWinningLine("X");
    if (playerWin) return finish("You win!", playerWin);

    const emptySquares = squares.flatMap((mark, square) => mark ? [] : [square]);
    if (!emptySquares.length) return finish("It’s a draw.");

    const reply = findWinningMove(emptySquares, "O")
      ?? findWinningMove(emptySquares, "X")
      ?? emptySquares[Math.floor(Math.random() * emptySquares.length)];
    squares[reply] = "O";
    const computerWin = getWinningLine("O");
    if (computerWin) return finish("Computer wins.", computerWin);
    render();
  }

  forehead.addEventListener("click", (event) => {
    if (!game.hidden) return;
    // Pointer input uses two quick taps. Keyboard and assistive activation use one.
    if (event.detail > 0 && event.timeStamp - previousTap > 450) {
      previousTap = event.timeStamp;
      return;
    }

    previousTap = -Infinity;
    squares.fill("");
    finished = false;
    render();
    game.hidden = false;
    forehead.setAttribute("aria-expanded", "true");
    status.textContent = "Your turn · X";
    buttons[0].focus();
  });
  forehead.hidden = false;
})();
