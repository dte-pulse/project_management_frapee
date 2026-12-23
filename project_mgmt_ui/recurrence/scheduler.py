import frappe
from frappe.utils import getdate

from project_mgmt_ui.recurrence.utils import get_next_occurrence, get_occurrence_datetimes
from project_mgmt_ui.todo.sync import sync_occurrence_to_personal_todo

MAX_OCCURRENCES_PER_RUN = 366


def create_due_tasks(today=None):
	"""Create tasks for all active recurrences whose next occurrence is due."""
	today = getdate(today) if today else getdate()
	recurrence_names = frappe.get_all(
		"Task Recurrence",
		filters={"status": "Active", "next_occurrence": ["<=", today]},
		pluck="name",
		order_by="creation asc",
	)

	for name in recurrence_names:
		try:
			process_recurrence(name, today)
			frappe.db.commit()
		except Exception:
			frappe.db.rollback()
			frappe.log_error(
				frappe.get_traceback(),
				f"Task Recurrence {name} failed",
			)


def process_recurrence(recurrence_name, today=None):
	rec = frappe.get_doc("Task Recurrence", recurrence_name)
	today = getdate(today) if today else getdate()

	if rec.status != "Active" or not rec.next_occurrence:
		return []
	if not frappe.db.exists("Task", rec.task):
		rec.db_set("status", "Stopped", update_modified=False)
		return []

	original_task = frappe.get_doc("Task", rec.task)
	created = []
	count = 0

	while (
		rec.status == "Active"
		and rec.next_occurrence
		and getdate(rec.next_occurrence) <= today
		and count < MAX_OCCURRENCES_PER_RUN
	):
		occurrence = getdate(rec.next_occurrence)
		if rec.end_date and occurrence > getdate(rec.end_date):
			rec.db_set("next_occurrence", None, update_modified=False)
			rec.db_set("status", "Stopped", update_modified=False)
			break

		task = create_occurrence_task(original_task, occurrence)
		created.append(task.name)

		next_occurrence = get_next_occurrence(rec, occurrence)
		if rec.end_date and next_occurrence and getdate(next_occurrence) > getdate(rec.end_date):
			next_occurrence = None
			rec.db_set("status", "Stopped", update_modified=False)
		rec.db_set("next_occurrence", next_occurrence, update_modified=False)
		rec.next_occurrence = next_occurrence
		count += 1

	return created


def create_occurrence_task(original_task, occurrence_date):
	start_dt, end_dt = get_occurrence_datetimes(original_task, occurrence_date)

	new_task = frappe.get_doc(
		{
			"doctype": "Task",
			"subject": original_task.subject,
			"project": original_task.project,
			"bucket": original_task.get("bucket"),
			"type": original_task.type,
			"priority": original_task.priority,
			"description": original_task.description,
			"company": original_task.company,
			"department": original_task.department,
			"parent_task": original_task.parent_task,
			"expected_time": original_task.expected_time,
			"status": "Open",
			"exp_start_date": start_dt,
			"exp_end_date": end_dt,
			"is_recurring": 0,
			"recurrence": None,
			"recurrence_source": original_task.get("recurrence_source") or original_task.name,
		}
	)
	new_task.flags.ignore_permissions = True
	new_task.insert()
	sync_occurrence_to_personal_todo(new_task, original_task)
	return new_task
