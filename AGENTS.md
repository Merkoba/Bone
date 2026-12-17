# Agent Guidelines

## Naming Style

- Do **not** prefix "private" or internal helper functions with a leading underscore (e.g., write `def do_something():`, not `def _do_something():`).
- Avoid leading underscores on module-level helper variables/constants and attributes as well — use normal, descriptive names (except standard Python dunder methods like `__init__` or `__post_init__`).

## Vertical Spacing (Blank Lines)

Follow a strict structural rule for blank lines rather than grouping statements by logical relatedness:

- **Keep consecutive single-line statements together** with no blank lines between them, even when they are logically unrelated.
- **Separate anything that spans multiple lines** from adjacent single-line statements and from other multi-line blocks with a blank line, even when they are logically related (do not add blank lines immediately after a block header or at the end of a block).
- This applies to **both** compound blocks (`if`/`else`, `for`, `while`, `try`/`except`, `with`) **and** single statements wrapped across multiple lines (e.g., multi-line function calls, assignments, or collection literals) — if a statement spans more than one line, treat it as a block.
- **Treat a leading comment and the code it describes as a block** — keep the comment directly attached to the code it describes (no blank line after the comment), and surround the whole comment + code unit with blank lines just like any other multi-line block. This applies to commented multi-line blocks as well as commented single-line statements:
  - A comment followed by a single-line statement forms a multi-line unit, so place a blank line before the comment and after the statement.
  - When a comment describes multiple consecutive single-line statements, keep those lines grouped directly under the comment, then add a blank line before unrelated statements that follow.
- **Exception for collection literals (lists, tuples, dicts, sets)**: do **not** add blank lines before comments or between multi-line items inside a collection literal — the formatter/linter removes empty lines between collection elements anyway, so keep elements and their comments compact inside the collection.

Example:

```python
some_action()
a = 5
x = len("something")

if a < 4:
    do_something()

b = 49
other_action()

# Leading comments belong to the block, so the blank line goes before the comment.
result = compute(
    a,
    b,
    flag=True,
)

c = result + 1

# A commented single line is also treated as a block.
limit = 10

d = c + limit

# Group consecutive lines together when the comment describes all of them.
prepare_input()
run_step()
save_output()

unrelated_action()

for x in some_list:
    x += 1

    if x > 4:
        print("ok")
    else:
        print("what")

    x += 2
    print(x)

items = [
    # Primary option
    make_item(
        name="first",
        enabled=True,
    ),
    # Fallback option (no blank line between items inside a collection)
    make_item(
        name="second",
        enabled=False,
    ),
]

something = 45
m = "another line"
```

## Comments

- Add clear, helpful comments whenever logic is complex, non-obvious, or hard to follow, explaining the intent or why an approach is used.
- When implementing new functions, include a brief comment or docstring describing what the function does.
- Avoid redundant comments that just restate obvious code; focus on making non-trivial behavior easy to understand at a glance.

## Scripts

scripts/* are extra python files, not part of the main program.

They can do things different and they don't need translation.

## Sanity Checks & Pushback

- If a request seems excessive, questionable, or would require a large refactor, heavy new dependencies, breaking changes, or anything otherwise drastic, **stop and warn the user first** instead of going straight ahead with it. Explain the tradeoffs, propose simpler alternatives if applicable, or ask clarifying questions to confirm before proceeding.

## End-of-Task Summary

At the end of a task, after summarizing what was done:

- **Vibe check**: Add a short, honest note on how the changes felt — e.g. whether they came out clean, proper, useful, and well-fitted to the codebase, or if anything felt awkward, hacky, fragile, or odd.
- **Suggested follow-ups**: If something obvious was left out of the request, or an adjacent, useful piece can be done right away to round out the work, briefly suggest it at the end so nothing important gets missed.

## Dependencies

When adding or removing dependencies, edit both requirements.txt and flake.nix or whatever file is relevant.

## Readme

If something changed and the readme must be updated then do that.

## Version Bump

If I ask you to bump the version then update files like flake.nix, pyproject.toml, and manifest.json