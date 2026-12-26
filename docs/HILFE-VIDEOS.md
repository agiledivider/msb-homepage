# Tutorial videos in the CMS (S5.44)

`/admin/hilfe` shows three German videos: `blogbeitrag` (create a blog post, with the previews), `event` (create and cancel an event) and `ki-zugang` (connect Claude). The view, the sidebar link and the "Anleitung" link on their forms are in `src/plugins/help/`.

- Files: `public/hilfe/<name>.mp4` (Git LFS), `.vtt` (captions), `.jpg` (poster); chapters in `src/plugins/help/chapters.json`. All are generated, don't edit them by hand.
- They are public files (`/hilfe/<name>.mp4`), so nothing confidential may be shown. They were recorded in a throwaway CMS with demo content.
- Source and how to record again: `videoedit` repo, `scripts/cms-tutorial/README.md`.
- **When a field or button on the blog, event or KI-Zugang form changes, the video is out of date**: record again or note it in the backlog.
- CI fetches the videos from LFS for the app image and fails if only pointer files arrive.
