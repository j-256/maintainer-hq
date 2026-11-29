#!/usr/bin/env python3
"""Restore a private D1 export and verify an isolated local D1 database"""
from contextlib import closing
from itertools import zip_longest
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory


MARKER = "hq_deployment_rehearsal_marker"


def identifier(name):
    return '"' + name.replace('"', '""') + '"'


def projection(column):
    name = identifier(column)
    return ("CASE typeof(" + name + ") WHEN 'text' THEN 'text:' || hex(CAST(" + name + " AS BLOB)) "
            "WHEN 'blob' THEN 'blob:' || hex(" + name + ") "
            "WHEN 'real' THEN 'real:' || printf('%!.26g', " + name + ") "
            "ELSE typeof(" + name + ") || ':' || quote(" + name + ") END")


def database_file(persist):
    matches = []
    for candidate in persist.rglob("*.sqlite"):
        if candidate.is_symlink():
            continue
        with closing(sqlite3.connect(candidate.as_uri() + "?mode=ro", uri=True)) as database:
            if database.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (MARKER,)
            ).fetchone():
                matches.append(candidate)
    if len(matches) != 1:
        raise ValueError("Expected one isolated rehearsal database")
    return matches[0]


def tables(database):
    return [row[0] for row in database.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' "
        "AND name != '_cf_KV' ORDER BY name"
    )]


def columns(database, table):
    return [row[1] for row in database.execute("PRAGMA table_info(" + identifier(table) + ")")]


def compare(source, restored):
    expected = tables(source)
    if not expected or expected != tables(restored):
        raise ValueError("Restored application tables differ from the export")
    for table in expected:
        names = columns(source, table)
        if names != columns(restored, table):
            raise ValueError("Restored database columns differ from the export")
        values = ",".join(projection(column) for column in names)
        order = ",".join(str(position) for position in range(1, len(names) + 1))
        query = "SELECT " + values + " FROM " + identifier(table) + " ORDER BY " + order
        for left, right in zip_longest(source.execute(query), restored.execute(query)):
            if left != right:
                raise ValueError("Restored database rows differ from the export")


def restore(export, persist):
    target = database_file(persist)
    with TemporaryDirectory(prefix="snapshot-", dir=export.parent) as scratch:
        with closing(sqlite3.connect(Path(scratch) / "snapshot.sqlite")) as source:
            source.execute("PRAGMA synchronous=OFF")
            source.executescript(export.read_text(encoding="utf-8"))
            if source.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
                raise ValueError("Export integrity check failed")
            if source.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Export foreign key check failed")
            with closing(sqlite3.connect(target)) as restored:
                source.backup(restored)
                compare(source, restored)


if __name__ == "__main__":
    try:
        if len(sys.argv) != 1:
            raise ValueError("Rehearsal uses fixed paths in the deployment run directory")
        restore(Path("database.sql"), Path.cwd() / "rehearsal")
    except Exception:
        print("Private export restoration or comparison failed", file=sys.stderr)
        sys.exit(1)
