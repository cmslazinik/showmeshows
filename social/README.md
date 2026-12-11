# Instagram posts

Only videos in this folder are ever posted to Instagram (@_showmeshows_, through Buffer),
and only after the owner has seen and approved the video and caption.
They are made by Claude from the site's own listings and designs, never from personal photos.
Served at showmeshows.net/social/<name>.mp4 and hidden from Google.

## Cover image (no black thumbnails)

Every video opens on a black frame before the title animates in, and Instagram uses the
first frame as the cover unless told otherwise. So every video posted through Buffer must
set a cover frame: `assets: [{video: {id, metadata: {thumbnailOffset: <ms>}}}]`, picking a
moment when the title card is fully on screen (check with
`ffmpeg -ss <seconds> -i video.mp4 -frames:v 1 cover.jpg`). Weekend videos: use the
"cover_ms" value in their .json (2500 ms).
