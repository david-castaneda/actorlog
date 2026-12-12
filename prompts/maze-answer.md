# Maze: answer

For the humans running [maze.md](maze.md). Don't give this to agents.

- Door code: **3816**.
- Shortest route from S (row 0, column 0) to E (row 7, column 7), 30 moves:

  ```
  E E S E S W S S S E N N E E S W S S W S E E N N E E S W S E
  ```

- It crosses sections in this order: A, C, A, B, D, C, D. Every section is needed, and A, C and D are
  each entered twice.
- The maze has a few loops, so other routes can be valid. Check one against the four sections put together:
  each move goes one square, and never through a wall.
