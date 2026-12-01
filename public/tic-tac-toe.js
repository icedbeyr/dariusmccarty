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

  function hasWon(mark) {
    return winningLines.some((line) => line.every((index) => squares[index] === mark));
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

  function finish(message) {
    finished = true;
    render();
    status.textContent = message;
    window.setTimeout(() => {
      const restoreFocus = game.contains(document.activeElement);
      game.hidden = true;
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
    if (hasWon("X")) return finish("You win!");

    const emptySquares = squares.flatMap((mark, square) => mark ? [] : [square]);
    if (!emptySquares.length) return finish("It’s a draw.");

    const reply = findWinningMove(emptySquares, "O")
      ?? findWinningMove(emptySquares, "X")
      ?? emptySquares[Math.floor(Math.random() * emptySquares.length)];
    squares[reply] = "O";
    if (hasWon("O")) return finish("Computer wins.");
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
