"""Regression for the production exam-start outage of 2026-12-01: Supabase's PostgREST sessions load `safeupdate`, which
rejects UPDATE/DELETE without a WHERE clause. No database function may contain one (see tools/check_safeupdate.py)."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
import check_safeupdate


def test_no_unqualified_update_or_delete_in_any_function():
    bad, n = check_safeupdate.offenders()
    assert n >= 75
    assert not bad, "UPDATE/DELETE without WHERE (fails under Supabase safeupdate): " + "; ".join(f"{a} {b}: {c}" for a, b, c in bad)


def test_checker_detects_the_original_defect():
    body = ("begin update _t set a = 1; update _t set b = (select x from y where z); update _t set c = 1 where true; "
            "update _t set d = 1 where id = 2; insert into t values (1) on conflict (id) do update set v = excluded.v; "
            "delete from t; delete from t where id = 1; end")
    bad = check_safeupdate.body_offenders(body)
    assert bad == ["update _t set a = 1", "update _t set b = (select x from y where z)", "delete from t"], bad
