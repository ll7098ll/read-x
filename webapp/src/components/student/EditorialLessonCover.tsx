import React from "react";
import readings from "../../data/editorialReadings.json";
import "../../next/reading.css";

/** 사진 표지가 있는 글의 표지. intro는 수업 첫머리의 그림과 한 줄 안내, shelf는 목록의 작은 그림이다. */
export function EditorialLessonCover({ lessonId, variant = "intro", fallback = null }: {
  lessonId?: string;
  variant?: "intro" | "shelf";
  fallback?: React.ReactElement | null;
}) {
  const reading = readings.find(entry => entry.id === lessonId);
  if (!reading) return fallback;
  const image = <img
    className="rd-photo"
    data-variant={variant}
    src={`${import.meta.env.BASE_URL || "/"}brand/editorial/${reading.image}`}
    width="1536"
    height="1024"
    alt={variant === "intro" ? reading.alt : ""}
    loading={variant === "shelf" ? "lazy" : "eager"}
    decoding="async"
  />;
  return variant === "intro"
    ? <figure className="rd-intro">{image}<figcaption><b>{reading.genre}</b>{reading.goal}</figcaption></figure>
    : image;
}
