"""Failures whose message can be shown to an administrator: never carries secrets."""


class PostaFailure(Exception):
    pass


class LoginRefused(PostaFailure):
    """Retrying with the same password could lock the mailbox at the provider."""
