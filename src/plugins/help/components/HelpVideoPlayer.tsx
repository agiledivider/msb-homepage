'use client'

import { useRef } from 'react'
import { clock, type HelpVideo } from '../videos'

/** One tutorial with German captions switched on and its chapters as jump buttons. */
export function HelpVideoPlayer({ video }: { video: HelpVideo }) {
  const player = useRef<HTMLVideoElement>(null)
  const jump = (startS: number) => {
    if (!player.current) return
    player.current.currentTime = startS
    // Rejects when paused again before it starts; nothing to do then.
    player.current.play().catch(() => {})
  }
  return (
    <section id={video.id} className="msb-help__video" aria-labelledby={`${video.id}-titel`}>
      <h2 id={`${video.id}-titel`}>{video.title}</h2>
      <p>{video.intro}</p>
      <div className="msb-help__player">
        <video ref={player} controls playsInline preload="none" poster={`/hilfe/${video.id}.jpg`}>
          <source src={`/hilfe/${video.id}.mp4`} type="video/mp4" />
          <track kind="captions" src={`/hilfe/${video.id}.vtt`} srcLang="de" label="Deutsch" default />
        </video>
        <ol className="msb-help__chapters" aria-label="Kapitel">
          {video.chapters.map((c) => (
            <li key={c.startS}>
              <button type="button" onClick={() => jump(c.startS)}>
                <span>{clock(c.startS)}</span> {c.title}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
