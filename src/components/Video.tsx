"use client";
import { useState } from "react";
import type { Video as V } from "@/lib/curriculum";
import { Play } from "./icons";

/** Carga el reproductor recién al tocarlo, para que la página sea liviana y no deje cookies de más. */
export function Video({ video }: { video: V }) {
  const [on, setOn] = useState(false);
  return (
    <div className="video">
      <div className="video-frame">
        {on ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
            title={video.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button onClick={() => setOn(true)} aria-label={`Reproducir: ${video.title}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" loading="lazy" />
            <span className="video-play"><Play /></span>
          </button>
        )}
      </div>
      <p><strong>{video.title}</strong><br />{video.channel}. <a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer">Abrir en YouTube</a></p>
    </div>
  );
}
