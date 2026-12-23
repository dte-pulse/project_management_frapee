import json

import frappe
from frappe import _
from frappe.utils import cint, getdate, now_datetime

TODO_TO_TASK_STATUS = {
	"Open": "Open",
	"In Progress": "Working",
	"Completed": "Completed",
}

# Task status -> Personal To Do status. "Cancelled" and "Template" are intentionally absent so
# personal entries keep their own status for these system states.
TASK_TO_TODO_STATUS = {
	"Open": "Open",
	"Working": "In Progress",
	"Pending Review": "In Progress",
	"Overdue": "In Progress",
	"Completed": "Completed",
}


def task_to_todo_status(task_status):
	return TASK_TO_TODO_STATUS.get(task_status or "")


def todo_to_task_status(todo_status):
	return TODO_TO_TASK_STATUS.get(todo_status or "")


def _task_write_allowed(task_name, user):
	task = frappe.get_doc("Task", task_name)
	if cint(task.docstatus) != 0:
		return None
	if not frappe.has_permission("Task", ptype="write", doc=task, user=user):
		return None
	return task


def sync_personal_todo_to_task(doc, old_status=None):
	"""Push a Personal To Do status change to its linked project Task.

	The Task is only changed when the To Do owner has write permission on it.
	"""
	if doc.get("source") != "Project Task" or not doc.get("project_task"):
		return False
	if old_status is not None and old_status == doc.get("status"):
		return False

	task_name = doc.get("project_task")
	if not frappe.db.exists("Task", task_name):
		return False

	user = doc.get("user") or frappe.session.user
	task = _task_write_allowed(task_name, user)
	if not task:
		return False

	target_status = todo_to_task_status(doc.get("status"))
	if not target_status:
		return False

	changed = False
	if task.get("status") != target_status:
		task.status = target_status
		changed = True

	if doc.get("status") == "Completed":
		if not task.get("completed_on"):
			task.completed_on = getdate()
			changed = True
		if task.get("completed_by") != user:
			task.completed_by = user
			changed = True
		if cint(task.get("progress")) != 100:
			task.progress = 100
			changed = True
	else:
		if task.get("completed_on"):
			task.completed_on = None
			changed = True
		if task.get("completed_by"):
			task.completed_by = None
			changed = True
		if target_status == "Open" and cint(task.get("progress")):
			task.progress = 0
			changed = True

	if not changed:
		return False

	frappe.flags.personal_todo_sync = True
	try:
		task.save(ignore_permissions=True)
	finally:
		frappe.flags.personal_todo_sync = False
	return True


def _task_deadline_date(task_doc):
	deadline = task_doc.get("exp_end_date") or task_doc.get("deadline")
	return getdate(deadline) if deadline else None


def _parse_assignees(value):
	if not value:
		return []
	try:
		parsed = json.loads(value)
		if isinstance(parsed, list):
			return [str(user) for user in parsed if user]
	except Exception:
		pass
	return [part.strip() for part in str(value).replace(",", " ").split() if part.strip()]


def sync_task_to_personal_todos(doc, method=None):
	"""Mirror a project Task status and deadline to linked Personal To Do records."""
	if frappe.flags.get("personal_todo_sync"):
		return
	if doc.get("doctype") != "Task":
		return

	new_status = task_to_todo_status(doc.get("status"))
	due_date = _task_deadline_date(doc)

	todos = frappe.get_all(
		"Personal To Do",
		filters={"source": "Project Task", "project_task": doc.name},
		fields=["name", "status", "due_date"],
	)
	for todo in todos:
		values = {}

		if new_status and todo.status != new_status:
			values["status"] = new_status
			if new_status == "Completed":
				values["completed_on"] = doc.get("completed_on") or now_datetime()
				values["completed_by"] = doc.get("completed_by") or frappe.session.user
			else:
				values["completed_on"] = None
				values["completed_by"] = None

		existing_due_date = getdate(todo.due_date) if todo.due_date else None
		if existing_due_date != due_date:
			values["due_date"] = due_date

		if values:
			frappe.db.set_value("Personal To Do", todo.name, values, update_modified=False)

	if doc.get("recurrence_source"):
		return

	_add_assigned_users_to_personal_todo(doc, new_status, due_date)


def _add_user_to_personal_todo(task_doc, user, status, due_date):
	if not due_date:
		return False
	if user in (None, "Guest") or not frappe.db.get_value("User", user, "enabled"):
		return False
	if frappe.db.exists("Personal To Do", {"user": user, "project_task": task_doc.name}):
		return False

	previous_flag = frappe.flags.get("personal_todo_system_insert")
	frappe.flags.personal_todo_system_insert = True
	try:
		doc = frappe.get_doc(
			{
				"doctype": "Personal To Do",
				"user": user,
				"source": "Project Task",
				"project_task": task_doc.name,
				"title": task_doc.subject or task_doc.name,
				"description": task_doc.description or "",
				"project": task_doc.project or None,
				"due_date": due_date,
				"status": status or "Open",
				"my_day": 0,
				"my_day_date": None,
			}
		)
		doc.flags.ignore_permissions = True
		doc.insert()
		return True
	finally:
		frappe.flags.personal_todo_system_insert = previous_flag


def _add_assigned_users_to_personal_todo(task_doc, status, due_date):
	"""Add assigned users with a deadline to their To Do so it appears in Planned."""
	if not due_date:
		return
	for user in _parse_assignees(task_doc.get("_assign")):
		_add_user_to_personal_todo(task_doc, user, status, due_date)


def sync_assignment_to_personal_todo(doc, method=None):
	"""Add a Task to an assignee's To Do as soon as the assignment is created or reopened."""
	if doc.get("reference_type") != "Task" or not doc.get("reference_name"):
		return
	if doc.get("status") in ("Closed", "Cancelled"):
		return
	if not doc.get("allocated_to"):
		return
	if not frappe.db.exists("Task", doc.reference_name):
		return

	task_doc = frappe.get_doc("Task", doc.reference_name)
	if task_doc.get("recurrence_source"):
		return
	status = task_to_todo_status(task_doc.get("status")) or "Open"
	_add_user_to_personal_todo(task_doc, doc.get("allocated_to"), status, _task_deadline_date(task_doc))


def sync_occurrence_to_personal_todo(task_doc, original_task):
	"""Add a new repeated-task occurrence to the To Do of users tracking the recurrence."""
	source_name = original_task.get("recurrence_source") or original_task.name
	occurrence_names = frappe.get_all(
		"Task",
		filters={"recurrence_source": source_name},
		pluck="name",
	)
	tracked_tasks = list({source_name, *occurrence_names})

	# Users tracking the original recurring task, or any occurrence of it, get the new occurrence.
	templates = frappe.get_all(
		"Personal To Do",
		filters={"source": "Project Task", "project_task": ["in", tracked_tasks]},
		fields=["name", "user", "important", "list", "project_task", "modified"],
		order_by="modified desc",
	)
	templates_by_user = {}
	for row in templates:
		if not row.user or row.user == "Guest":
			continue
		existing = templates_by_user.get(row.user)
		if not existing:
			templates_by_user[row.user] = row
		elif row.project_task == source_name and existing.project_task != source_name:
			templates_by_user[row.user] = row

	status = task_to_todo_status(task_doc.get("status")) or "Open"
	due_date = task_doc.get("exp_end_date") or task_doc.get("exp_start_date")
	due_date = getdate(due_date) if due_date else None
	created = []

	previous_flag = frappe.flags.get("personal_todo_system_insert")
	frappe.flags.personal_todo_system_insert = True
	try:
		for user, template in templates_by_user.items():
			if frappe.db.exists("Personal To Do", {"user": user, "project_task": task_doc.name}):
				continue

			list_name = None
			if template.list:
				list_owner = frappe.db.get_value("Personal To Do List", template.list, "user")
				if list_owner == user:
					list_name = template.list

			doc = frappe.get_doc(
				{
					"doctype": "Personal To Do",
					"user": user,
					"source": "Project Task",
					"project_task": task_doc.name,
					"title": task_doc.subject or task_doc.name,
					"description": task_doc.description or "",
					"project": task_doc.project or None,
					"due_date": due_date,
					"status": status,
					"important": cint(template.important),
					"list": list_name,
					"my_day": 0,
					"my_day_date": None,
				}
			)
			doc.flags.ignore_permissions = True
			doc.insert()
			created.append(doc.name)
	finally:
		frappe.flags.personal_todo_system_insert = previous_flag

	return created
