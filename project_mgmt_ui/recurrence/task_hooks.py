import frappe
from frappe import _
from frappe.utils import getdate

from project_mgmt_ui.recurrence.utils import (
	REPEAT_OPTIONS,
	get_next_occurrence,
	repeat_option_from_recurrence,
	schedule_from_repeat_option,
)


def validate_task(doc, method=None):
	if doc.get("bucket"):
		bucket = frappe.db.get_value(
			"Project Bucket", doc.get("bucket"), ["project", "is_active"], as_dict=True
		)
		if not bucket:
			frappe.throw(_("Project Bucket {0} not found.").format(doc.get("bucket")))
		if doc.get("project") and bucket.project != doc.get("project"):
			frappe.throw(
				_("Bucket {0} belongs to Project {1}, not {2}.").format(
					frappe.bold(doc.get("bucket")),
					frappe.bold(bucket.project),
					frappe.bold(doc.get("project")),
				)
			)
		if not doc.get("project") and bucket.project:
			doc.project = bucket.project

	if doc.get("is_recurring") and doc.get("recurrence"):
		recurrence_task = frappe.db.get_value("Task Recurrence", doc.get("recurrence"), "task")
		if recurrence_task and doc.name and recurrence_task != doc.name:
			frappe.throw(
				_("Recurrence {0} belongs to Task {1}.").format(
					frappe.bold(doc.get("recurrence")), frappe.bold(recurrence_task)
				)
			)


def _set_repeat_days(recurrence, days):
	recurrence.repeat_on = []
	for day in days or []:
		recurrence.append("repeat_on", {"day": day})


def _get_linked_recurrence(doc):
	recurrence_name = doc.get("recurrence") or frappe.db.get_value(
		"Task Recurrence", {"task": doc.name}, "name", order_by="creation asc"
	)
	if recurrence_name and frappe.db.exists("Task Recurrence", recurrence_name):
		return frappe.get_doc("Task Recurrence", recurrence_name)
	return None


def sync_task_recurrence(doc, method=None):
	"""Sync the Repeat dropdown on Task with its Task Recurrence record."""
	rec = _get_linked_recurrence(doc)
	repeat_option = doc.get("repeat")

	if not repeat_option:
		repeat_option = repeat_option_from_recurrence(rec) if rec else "Does not repeat"

	if repeat_option not in REPEAT_OPTIONS:
		repeat_option = "Does not repeat"

	if repeat_option == "Does not repeat":
		if rec and rec.task == doc.name:
			if rec.status != "Stopped" or rec.next_occurrence:
				frappe.db.set_value(
					"Task Recurrence",
					rec.name,
					{"status": "Stopped", "next_occurrence": None},
					update_modified=False,
				)
			frappe.db.set_value("Task", doc.name, "is_recurring", 0, update_modified=False)
		return

	start_date = (
		getdate(doc.get("exp_start_date"))
		if doc.get("exp_start_date")
		else (getdate(rec.start_date) if rec else getdate())
	)

	if repeat_option == "Customised":
		if rec:
			if rec.status != "Active":
				rec.status = "Active"
				if not rec.next_occurrence:
					rec.next_occurrence = get_next_occurrence(rec, rec.start_date)
					if rec.end_date and rec.next_occurrence and getdate(rec.next_occurrence) > getdate(
						rec.end_date
					):
						rec.next_occurrence = None
						rec.status = "Stopped"
				rec.save()
		else:
			rec = frappe.get_doc(
				{
					"doctype": "Task Recurrence",
					"task": doc.name,
					"frequency": "Daily",
					"repeat_every": 1,
					"start_date": start_date,
					"status": "Active",
				}
			)
			rec.flags.ignore_permissions = True
			rec.insert()
	else:
		schedule = schedule_from_repeat_option(repeat_option, start_date)
		if rec:
			rec.frequency = schedule["frequency"]
			rec.repeat_every = schedule["repeat_every"]
			rec.start_date = start_date
			rec.status = "Active"
			_set_repeat_days(rec, schedule["days"])
			rec.save()
		else:
			rec = frappe.get_doc(
				{
					"doctype": "Task Recurrence",
					"task": doc.name,
					"frequency": schedule["frequency"],
					"repeat_every": schedule["repeat_every"],
					"start_date": start_date,
					"status": "Active",
					"repeat_on": [{"day": day} for day in schedule["days"]],
				}
			)
			rec.flags.ignore_permissions = True
			rec.insert()

	frappe.db.set_value(
		"Task",
		doc.name,
		{
			"is_recurring": 1,
			"recurrence": rec.name,
			"repeat": repeat_option,
		},
		update_modified=False,
	)
