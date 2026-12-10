import { ImgHTMLAttributes } from "react";

/** Photo with a drawn fallback when the remote image cannot load. */
export default function Img({ src, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img loading="lazy" {...props} src={src || "/placeholder.svg"}
      onError={(e) => { if (!e.currentTarget.src.endsWith("/placeholder.svg")) e.currentTarget.src = "/placeholder.svg"; }} />
  );
}
