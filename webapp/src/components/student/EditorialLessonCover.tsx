import React from "react";
import readings from "../../data/editorialReadings.json";
import "./editorial-lesson-cover.css";

export function EditorialLessonCover({ lessonId, variant = "intro", fallback = null }: {
  lessonId?: string;
  variant?: "intro" | "shelf";
  fallback?: React.ReactElement | null;
}) {
  const reading = readings.find(entry => entry.id === lessonId);
  if (!reading) return fallback;
  const image = <img
    className={`editorial-lesson-cover editorial-lesson-cover--${variant}`}
    src={`${import.meta.env.BASE_URL || "/"}brand/editorial/${reading.image}`}
    width="1536"
    height="1024"
    alt={variant === "intro" ? reading.alt : ""}
    loading={variant === "shelf" ? "lazy" : "eager"}
    decoding="async"
  />;
  return variant === "intro"
    ? <figure className="editorial-lesson-intro">{image}<figcaption><span>{reading.genre}</span> {reading.goal}</figcaption></figure>
    : image;
}
