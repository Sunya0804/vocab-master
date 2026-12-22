# Listening releases

The Pages app loads one lightweight same-origin index only after a listening
bank is opened, then its content-addressed JSON shard. Releases host the MP3
files; neither the service worker nor the shell preloads bulk audio. The
index contains only published, tested banks. Unmatched data keeps the existing
device voice/transcript. The two original pinned pilot tracks still work.

1. Render from a named repository revision using the offline project recipes.
2. Upload immutable, digest-named MP3s to the project's GitHub Release. Check
   downloaded SHA-256, a subsequent HTTP 206 range response, decode and cue
   boundaries before indexing. Never overwrite an asset in place.
3. Merge verified metadata into the catalog, e.g.
   `python3 scripts/build-listening-catalog.py --ref HEAD --tag AUDIO_TAG render-output/*.json`.
   Re-run the app tests and exercise an early, middle and late cue, targeted
   review and a fallback. Commit the index and its new shards together. Keep
   recently used old shards for already-open clients.
4. Partial English practice shards are supported. Mixed English mocks use device voice for uncovered questions. Without an English
   device voice API the entire section must match; German timed no-voice mode
   requires all requested groups to match. If a round is not fully recorded
   yet, don't count it as a recorded exam.

All clock/answer delays stay in the app; do not encode answer windows in
recordings. The line-review player uses a recorded cue only with an exact
sentence boundary. Without one, it retains the existing device-voice review.
