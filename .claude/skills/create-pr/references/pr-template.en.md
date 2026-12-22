# PR Body Template (English)

Use for overseas / English-speaking open source projects. Replace every `<...>` placeholder with real content.

```markdown
## Summary

<One to three sentences: what this PR changes and why.>

## Changes

- <Behavior or user-visible change>
- <Behavior or user-visible change>

## Review notes

<Where reviewers should look closely: risky logic, API contract changes, trade-offs, things intentionally left out. Write "None" if not applicable.>

## Test plan

- [ ] `bun run lint`: <result>
- [ ] `bun run test`: <result, number of tests>
- [ ] `bun run build`: <result>
- [ ] <Manual check, if any>

## Related issues

<Closes #123 / None>
```

## Guidelines

- The Summary must explain why, not list files.
- Changes describe how behavior differs, not a re-read of the diff.
- Check a Test plan box only if the command actually ran and passed. Otherwise leave it unchecked and state why.
- Check screenshots and logs for sensitive data before attaching.
