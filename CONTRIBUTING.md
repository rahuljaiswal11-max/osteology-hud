# Contributing to Osteology HUD

1. Fork the repository and create a branch (`feat/<name>`, `fix/<name>`, `docs/<name>`, `chore/<name>`).
2. Follow [Conventional Commits](https://www.conventionalcommits.org/).
3. Run checks before opening a PR:
   ```bash
   npm run lint
   npm run build
   python3 scripts/update_readme.py
   python3 scripts/update_readme.py --validate-only
   ```
4. Preserve the non-diagnostic RGB disclaimer and always label synthetic/fallback telemetry explicitly.
