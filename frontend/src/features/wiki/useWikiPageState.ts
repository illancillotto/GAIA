"use client";

import { useEffect, useRef, useState } from "react";

import { getMyWikiRequests, getWikiArticles } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import type { WikiArticleGroup, WikiRequest } from "./types";
import type { useWikiChat } from "./useWikiChat";
import { formatArticleLabel } from "./wiki-page-panels";

async function fetchArticles(): Promise<WikiArticleGroup[]> {
  const token = getStoredAccessToken();
  if (!token) return [];
  return getWikiArticles(token);
}

export function useWikiPageState() {
  const [articles, setArticles] = useState<WikiArticleGroup[]>([]);
  const [selected, setSelected] = useState<WikiArticleGroup | null>(null);
  const [loadingArticles, setLoadingArticles] = useState(true);
  const [articleQuery, setArticleQuery] = useState("");
  const [myRequests, setMyRequests] = useState<WikiRequest[]>([]);
  const [requestSuccessMessage, setRequestSuccessMessage] = useState<string | null>(null);
  const autoAskedQuestionRef = useRef<string | null>(null);

  const [chatScope, setChatScope] = useState<"article" | "codebase">("codebase");
  return {
    articles,
    setArticles,
    selected,
    setSelected,
    loadingArticles,
    setLoadingArticles,
    articleQuery,
    setArticleQuery,
    myRequests,
    setMyRequests,
    requestSuccessMessage,
    setRequestSuccessMessage,
    autoAskedQuestionRef,
    chatScope,
    setChatScope,
  };
}

export type WikiPageState = ReturnType<typeof useWikiPageState>;

export function useWikiPageEffects(
  {
    articles,
    setArticles,
    selected,
    setSelected,
    setLoadingArticles,
    articleQuery,
    setMyRequests,
    autoAskedQuestionRef,
    setChatScope,
  }: WikiPageState,
  initialQuestion: string,
  sendMessage: ReturnType<typeof useWikiChat>["sendMessage"],
) {
  const normalizedQuery = articleQuery.trim().toLowerCase();
  const filteredArticles = normalizedQuery
    ? articles.filter((article) => {
        const label = formatArticleLabel(article.source_file).toLowerCase();
        return (
          label.includes(normalizedQuery) ||
          article.source_file.toLowerCase().includes(normalizedQuery)
        );
      })
    : articles;

  useEffect(() => {
    fetchArticles()
      .then((data) => {
        setArticles(data);
        if (data.length > 0) {
          setSelected(data[0]);
        }
      })
      .finally(() => setLoadingArticles(false));
  }, [setArticles, setSelected, setLoadingArticles]);

  useEffect(() => {
    async function loadMyRequests() {
      const token = getStoredAccessToken();
      if (!token) return;
      try {
        const items = await getMyWikiRequests(token);
        setMyRequests(items.slice(0, 5));
      } catch {
        setMyRequests([]);
      }
    }

    void loadMyRequests();
  }, [setMyRequests]);

  useEffect(() => {
    if (filteredArticles.length === 0) {
      return;
    }

    if (!selected || !filteredArticles.some((article) => article.source_file === selected.source_file)) {
      setSelected(filteredArticles[0]);
    }
  }, [filteredArticles, selected, setSelected]);

  useEffect(() => {
    if (!initialQuestion) {
      return;
    }
    setChatScope("codebase");
    if (autoAskedQuestionRef.current === initialQuestion) {
      return;
    }
    autoAskedQuestionRef.current = initialQuestion;
    void sendMessage(initialQuestion);
  }, [initialQuestion, sendMessage, setChatScope, autoAskedQuestionRef]);

  return filteredArticles;
}
