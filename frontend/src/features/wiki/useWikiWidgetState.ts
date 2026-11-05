"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { createWikiRequestWithArtifacts } from "@/lib/api";
import { getStoredAccessToken } from "@/lib/auth";
import { buildWikiRequestPayload, captureWikiRequestArtifacts, prepareWikiSupportHref } from "./request-support";
import { useWikiChat } from "./useWikiChat";

export function useWikiWidgetState() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [savedRequest, setSavedRequest] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isEmbeddedWorkspace, setIsEmbeddedWorkspace] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousPathRef = useRef(pathname);

  const { messages, conversationId, loading, responsePhase, timeToFirstChunkMs, sendMessage, clearMessages } = useWikiChat();

  useEffect(() => {
    setIsEmbeddedWorkspace(new URLSearchParams(window.location.search).get("embedded") === "1");
    setMounted(true);
  }, [pathname]);

  useEffect(() => {
    if (previousPathRef.current !== pathname) {
      previousPathRef.current = pathname;
      clearMessages();
      setInput("");
      setSavedRequest(false);
    }
  }, [clearMessages, pathname]);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      inputRef.current?.focus();
    }
  }, [open, messages]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return {
    pathname,
    open,
    setOpen,
    input,
    setInput,
    savedRequest,
    setSavedRequest,
    mounted,
    isEmbeddedWorkspace,
    messagesEndRef,
    inputRef,
    messages,
    conversationId,
    loading,
    responsePhase,
    timeToFirstChunkMs,
    sendMessage,
    clearMessages,
  };
}

export type WikiWidgetState = ReturnType<typeof useWikiWidgetState>;

export function createWikiWidgetActions(state: WikiWidgetState) {
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!state.input.trim()) return;
    state.sendMessage(state.input);
    state.setInput("");
    state.setSavedRequest(false);
  }

  async function handleQuickRequest(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    const token = getStoredAccessToken();
    if (!token) {
      return;
    }
    const payload = buildWikiRequestPayload({
      intent,
      pathname: state.pathname,
      contextArticle: undefined,
      conversationId: state.conversationId,
      messages: state.messages,
      assistantAnswer: answer,
      sourceChannel: "widget",
    });
    const artifacts = await captureWikiRequestArtifacts();
    await createWikiRequestWithArtifacts(token, payload, artifacts);
    state.setSavedRequest(true);
  }

  async function handleOpenSupport(intent: "help_request" | "bug_report" | "feature_request", answer: string) {
    const href = await prepareWikiSupportHref({
      intent,
      pathname: state.pathname,
      conversationId: state.conversationId,
      messages: state.messages,
      assistantAnswer: answer,
    });
    window.location.href = href;
  }

  return {
    handleSubmit,
    handleQuickRequest,
    handleOpenSupport,
  };
}

export type WikiWidgetActions = ReturnType<typeof createWikiWidgetActions>;
