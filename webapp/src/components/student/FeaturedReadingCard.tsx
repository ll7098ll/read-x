import React from "react";
import { ArrowUpRight } from "lucide-react";
import { corpusLessons } from "../../data/corpusReading";
import readings from "../../data/editorialReadings.json";
import { openLocalReading } from "../../services/localReadingNavigation";
import { EditorialLessonCover } from "./EditorialLessonCover";

export function FeaturedReadingCard({ grade }: { grade: number }) {
  const reading = readings.find(entry => entry.grade === grade);
  if (!reading) return null;
  const content = <>
    <EditorialLessonCover lessonId={reading.id} variant="shelf"/>
    <span className="editorial-featured-copy">
      <small>초등 {grade}학년 · {reading.genre}</small><strong>{reading.title}</strong>
      <span>{reading.goal}</span>
    </span>
    <span className="editorial-featured-action">{reading.workbook ? "교재 열기" : "읽기 체험"} <ArrowUpRight size={18} aria-hidden="true"/></span>
  </>;
  if (reading.workbook) return <a className="editorial-featured-lesson"
    href={`${import.meta.env.BASE_URL || "/"}workbooks/${reading.workbook}#${reading.id}-intro`}>{content}</a>;
  const lesson = corpusLessons.find(entry => entry.id === reading.id && entry.version === reading.version);
  if (!lesson) return null;
  return <button className="editorial-featured-lesson" onClick={() => openLocalReading(lesson)}>{content}</button>;
}
