<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->
- Phaser game code lives in src/game and is loaded via dynamic import in useEffect; Phaser touches window so it must never run during SSR.
- Settings Google sign-in uses the generated Lovable Cloud OAuth helper with a public same-origin return URL; the existing account listener owns session updates so preview and published sign-in share one flow.
- Preserve imported generated sprite metadata verbatim; validate animation rows in the game adapter so regeneration does not erase type safety.
- Load game media through committed asset pointers so sprite updates use immutable CDN URLs.
- Apply individually uploaded animation strips through spriteOverrides with shared foot/body anchors; leave unrelated animations and generated form metadata unchanged.
- Determine movement mirroring from the active override key, not the form, because uploaded strips face right while generated sheets contain separate directional rows.
- Normalize mixed-sheet body sizes through spriteGeometry and transmit the actual scale online; aura extents must not determine fighter size or hitboxes.
- Room links bind one opposite-role peer and clear search timers on handshake completion; match ownership, not renderer cleanup, closes the connection.
- Fighter strips are rebuilt from original sheets by tools/prepare_pose_strips.py with one scale per animation and feet centred in the cell; strips that reach sideways use wider cells listed in WIDE_STRIPS, and entities derive horizontal anchors from the current frame width — so wide poses never get shifted or cut.
