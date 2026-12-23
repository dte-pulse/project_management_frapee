import json
from datetime import datetime, timedelta

import frappe
from frappe import _
from frappe.utils import add_days, cint, cstr, flt, get_datetime, getdate


MANAGER_ROLES = {"System Manager", "Projects Manager", "HR Manager", "HR User"}
WEEKLY_TITLE_PREFIX = "Weekly Timesheet"


def _can_select_other_employee():
	return bool(set(frappe.get_roles(frappe.session.user)) & MANAGER_ROLES)


def _get_own_employee():
	return frappe.db.get_value(
		"Employee",
		{"user_id": frappe.session.user, "status": "Active"},
		["name", "employee_name", "company", "department"],
		as_dict=True,
	)


def _resolve_employee(employee=None):
	own = _get_own_employee()
	can_select = _can_select_other_employee()

	if employee:
		employee = cstr(employee)
		if not can_select and own and employee != own.name:
			frappe.throw(_("You can only view your own timesheet."), frappe.PermissionError)
		if not can_select and not own:
			frappe.throw(_("No Employee record is linked to your user."))
		emp = frappe.db.get_value(
			"Employee",
			employee,
			["name", "employee_name", "company", "department"],
			as_dict=True,
		)
		if not emp:
			frappe.throw(_("Employee {0} not found.").format(employee))
		return emp, can_select

	if own:
		return own, can_select

	if can_select:
		emp = frappe.get_all(
			"Employee",
			filters={"status": "Active"},
			fields=["name", "employee_name", "company", "department"],
			order_by="name asc",
			limit=1,
		)
		if emp:
			return emp[0], can_select

	frappe.throw(_("No Employee record is linked to your user."))


def _week_bounds(week_start=None):
	week_start = getdate(week_start) if week_start else getdate()
	week_start = add_days(week_start, -week_start.weekday())
	week_end = add_days(week_start, 6)
	return week_start, week_end


def _weekly_title(week_start, week_end):
	return f"{WEEKLY_TITLE_PREFIX} ({week_start} to {week_end})"


def _parse_entries(entries):
	if not entries:
		return []
	if isinstance(entries, str):
		entries = json.loads(entries)
	return [e for e in entries if e.get("name") and e.get("parent")]


def _get_week_logs(employee, week_start, week_end):
	parents = frappe.get_all(
		"Timesheet",
		filters={
			"employee": employee,
			"docstatus": ["<", 2],
			"start_date": ["<=", week_end],
			"end_date": [">=", week_start],
		},
		fields=["name", "docstatus", "title", "status", "start_date", "end_date"],
	)
	if not parents:
		return []

	parent_map = {p.name: p for p in parents}
	logs = frappe.get_all(
		"Timesheet Detail",
		filters={
			"parent": ["in", list(parent_map)],
			"parenttype": "Timesheet",
			"parentfield": "time_logs",
		},
		fields=[
			"name",
			"parent",
			"project",
			"task",
			"activity_type",
			"description",
			"is_billable",
			"from_time",
			"to_time",
			"hours",
		],
		order_by="from_time asc",
	)

	result = []
	for log in logs:
		if not log.from_time:
			continue
		date = getdate(log.from_time)
		if week_start <= date <= week_end:
			log["docstatus"] = cint(parent_map[log.parent].docstatus)
			log["date"] = str(date)
			result.append(log)
	return result


def _find_weekly_draft(employee, week_start, week_end):
	return frappe.db.get_value(
		"Timesheet",
		{
			"employee": employee,
			"docstatus": 0,
			"title": _weekly_title(week_start, week_end),
		},
		"name",
		order_by="creation asc",
	)


@frappe.whitelist()
def get_weekly_data(week_start=None, employee=None):
	week_start, week_end = _week_bounds(week_start)
	emp, can_select = _resolve_employee(employee)

	logs = _get_week_logs(emp.name, week_start, week_end)

	groups = {}
	rows = []
	for log in logs:
		key = "\x1f".join(
			[
				cstr(log.project),
				cstr(log.task),
				cstr(log.activity_type),
				cstr(log.description),
				str(cint(log.is_billable)),
				str(cint(log.docstatus)),
			]
		)
		row = groups.get(key)
		if not row:
			row = {
				"key": key,
				"project": log.project or "",
				"task": log.task or "",
				"activity_type": log.activity_type or "",
				"description": log.description or "",
				"is_billable": cint(log.is_billable),
				"docstatus": cint(log.docstatus),
				"cells": {},
				"total_hours": 0.0,
			}
			groups[key] = row
			rows.append(row)

		cell = row["cells"].setdefault(log.date, {"hours": 0.0, "entries": []})
		cell["hours"] = flt(cell["hours"] + flt(log.hours), 2)
		cell["entries"].append(
			{"name": log.name, "parent": log.parent, "docstatus": cint(log.docstatus)}
		)
		row["total_hours"] = flt(row["total_hours"] + flt(log.hours), 2)

	activity_types = frappe.get_all(
		"Activity Type",
		filters={"disabled": 0},
		pluck="name",
		order_by="name asc",
	)

	employees = []
	if can_select:
		employees = frappe.get_all(
			"Employee",
			filters={"status": "Active"},
			fields=["name", "employee_name"],
			order_by="employee_name asc",
			limit=500,
		)

	timesheets = frappe.get_all(
		"Timesheet",
		filters={
			"employee": emp.name,
			"docstatus": ["<", 2],
			"start_date": ["<=", week_end],
			"end_date": [">=", week_start],
		},
		fields=["name", "status", "docstatus", "title"],
		order_by="creation asc",
	)

	return {
		"week_start": str(week_start),
		"week_end": str(week_end),
		"dates": [str(add_days(week_start, i)) for i in range(7)],
		"employee": emp.name,
		"employee_name": emp.employee_name,
		"can_select_employee": can_select,
		"employees": employees,
		"activity_types": activity_types,
		"rows": rows,
		"weekly_draft": _find_weekly_draft(emp.name, week_start, week_end),
		"timesheets": timesheets,
	}


def _find_slot(employee, date, hours, exclude_entry=None):
	day_start = datetime.combine(date, datetime.min.time()).replace(hour=9)
	day_end = day_start + timedelta(days=1)

	ts = frappe.qb.DocType("Timesheet")
	tsd = frappe.qb.DocType("Timesheet Detail")
	query = (
		frappe.qb.from_(tsd)
		.join(ts)
		.on(ts.name == tsd.parent)
		.select(tsd.from_time, tsd.to_time)
		.where(
			(ts.employee == employee)
			& (ts.docstatus < 2)
			& (tsd.parenttype == "Timesheet")
			& (tsd.parentfield == "time_logs")
			& (tsd.from_time >= day_start)
			& (tsd.from_time < day_end)
		)
	)
	if exclude_entry:
		query = query.where(tsd.name != exclude_entry)

	start = day_start
	for row in query.run(as_dict=True):
		if row.to_time and get_datetime(row.to_time) > start:
			start = get_datetime(row.to_time)

	return start, start + timedelta(hours=hours)


def _get_or_create_weekly_timesheet(employee, week_start, week_end, time_log=None):
	name = _find_weekly_draft(employee, week_start, week_end)
	if name:
		doc = frappe.get_doc("Timesheet", name)
		if time_log:
			doc.append("time_logs", time_log)
			doc.save()
		return doc

	emp = frappe.get_cached_doc("Employee", employee)
	company = (
		emp.company
		or frappe.defaults.get_user_default("company")
		or frappe.defaults.get_global_default("company")
	)
	currency = frappe.db.get_value("Company", company, "default_currency") if company else None
	naming_series = frappe.get_meta("Timesheet").get_field("naming_series").options or "TS-.YYYY.-"

	doc = frappe.get_doc(
		{
			"doctype": "Timesheet",
			"naming_series": naming_series.split("\n")[0],
			"employee": emp.name,
			"employee_name": emp.employee_name,
			"company": company,
			"department": emp.department,
			"currency": currency,
			"title": _weekly_title(week_start, week_end),
			"time_logs": [time_log] if time_log else [],
		}
	)
	doc.insert()
	return doc


def _delete_entries(entries):
	by_parent = {}
	for entry in entries:
		by_parent.setdefault(entry["parent"], []).append(entry["name"])

	for parent, names in by_parent.items():
		doc = frappe.get_doc("Timesheet", parent)
		if doc.docstatus != 0:
			frappe.throw(_("Submitted timesheets cannot be edited."))
		for row in list(doc.time_logs):
			if row.name in names:
				doc.remove(row)
		if not doc.time_logs and doc.title and doc.title.startswith(WEEKLY_TITLE_PREFIX):
			frappe.delete_doc("Timesheet", doc.name, ignore_permissions=True)
		else:
			doc.save()


@frappe.whitelist()
def save_cell(
	week_start,
	employee,
	date,
	hours=0,
	project=None,
	task=None,
	activity_type=None,
	description=None,
	is_billable=0,
	entries=None,
):
	week_start, week_end = _week_bounds(week_start)
	emp, _can_select = _resolve_employee(employee)
	date = getdate(date)
	if not (week_start <= date <= week_end):
		frappe.throw(_("Date is outside the selected week."))

	hours = flt(hours)
	if hours < 0 or hours > 24:
		frappe.throw(_("Hours must be between 0 and 24."))

	entries = _parse_entries(entries)
	for entry in entries:
		parent_docstatus = frappe.db.get_value("Timesheet", entry["parent"], "docstatus")
		if cint(parent_docstatus) != 0:
			frappe.throw(_("Submitted timesheets cannot be edited."))

	if hours <= 0:
		_delete_entries(entries)
		return {"hours": 0, "entries": []}

	project = project or None
	task = task or None
	activity_type = activity_type or None
	description = description or None
	is_billable = cint(is_billable)

	if entries:
		target = entries[0]
		if len(entries) > 1:
			_delete_entries(entries[1:])

		doc = frappe.get_doc("Timesheet", target["parent"])
		row = next((r for r in doc.time_logs if r.name == target["name"]), None)
		if not row:
			frappe.throw(_("Time log row not found."))

		from_time, to_time = _find_slot(emp.name, date, hours, exclude_entry=row.name)
		row.project = project
		row.task = task
		row.activity_type = activity_type
		row.description = description
		row.is_billable = is_billable
		row.from_time = from_time
		row.to_time = to_time
		row.hours = hours
		row.billing_hours = hours if is_billable else 0
		doc.save()
		row = next((r for r in doc.time_logs if r.name == target["name"]), row)
		return {
			"hours": flt(row.hours, 2),
			"entries": [{"name": row.name, "parent": doc.name, "docstatus": 0}],
			"row": {
				"project": row.project or "",
				"task": row.task or "",
				"activity_type": row.activity_type or "",
				"description": row.description or "",
				"is_billable": cint(row.is_billable),
			},
		}

	from_time, to_time = _find_slot(emp.name, date, hours)
	doc = _get_or_create_weekly_timesheet(
		emp.name,
		week_start,
		week_end,
		{
			"project": project,
			"task": task,
			"activity_type": activity_type,
			"description": description,
			"is_billable": is_billable,
			"billing_hours": hours if is_billable else 0,
			"from_time": from_time,
			"to_time": to_time,
			"hours": hours,
		},
	)
	row = doc.time_logs[-1]
	return {
		"hours": flt(row.hours, 2),
		"entries": [{"name": row.name, "parent": doc.name, "docstatus": 0}],
		"row": {
			"project": row.project or "",
			"task": row.task or "",
			"activity_type": row.activity_type or "",
			"description": row.description or "",
			"is_billable": cint(row.is_billable),
		},
	}


@frappe.whitelist()
def update_row_meta(
	week_start,
	employee,
	entries,
	project=None,
	task=None,
	activity_type=None,
	description=None,
	is_billable=0,
):
	week_start, week_end = _week_bounds(week_start)
	_resolve_employee(employee)
	entries = _parse_entries(entries)
	if not entries:
		return

	project = project or None
	task = task or None
	activity_type = activity_type or None
	description = description or None
	is_billable = cint(is_billable)

	by_parent = {}
	for entry in entries:
		by_parent.setdefault(entry["parent"], []).append(entry["name"])

	for parent, names in by_parent.items():
		doc = frappe.get_doc("Timesheet", parent)
		if doc.docstatus != 0:
			frappe.throw(_("Submitted timesheets cannot be edited."))
		for row in doc.time_logs:
			if row.name in names:
				row.project = project
				row.task = task
				row.activity_type = activity_type
				row.description = description
				row.is_billable = is_billable
				row.billing_hours = flt(row.hours) if is_billable else 0
		doc.save()


@frappe.whitelist()
def delete_row(week_start, employee, entries):
	week_start, week_end = _week_bounds(week_start)
	_resolve_employee(employee)
	entries = _parse_entries(entries)
	if entries:
		_delete_entries(entries)
