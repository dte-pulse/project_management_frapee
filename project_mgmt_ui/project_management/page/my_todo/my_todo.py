import json

import frappe
from frappe import _
from frappe.utils import cint, cstr, get_datetime, getdate, today

from project_mgmt_ui.todo.sync import task_to_todo_status

TODO_STATUSES = ("Open", "In Progress", "Completed")
SOURCE_PROJECT_TASK = "Project Task"
SOURCE_PERSONAL_TASK = "Personal Task"

TODO_FIELDS = [
	"name",
	"title",
	"description",
	"source",
	"project_task",
	"project",
	"due_date",
	"reminder",
	"important",
	"my_day",
	"my_day_date",
	"status",
	"completed_on",
	"completed_by",
	"list",
	"user",
	"creation",
	"modified",
]


def _require_login():
	user = frappe.session.user
	if not user or user == "Guest":
		frappe.throw(_("Please log in to use To Do."), frappe.PermissionError)
	return user


def _to_bool(value):
	if isinstance(value, str):
		return value.strip().lower() in ("1", "true", "yes", "on")
	return bool(cint(value))


def _parse_json(value, default=None):
	if default is None:
		default = {}
	if value is None or value == "":
		return default
	if isinstance(value, (dict, list)):
		return value
	try:
		return json.loads(value)
	except Exception:
		return default


def _parse_names(value):
	if not value:
		return []
	if isinstance(value, str):
		try:
			value = json.loads(value)
		except Exception:
			value = [part.strip() for part in value.split(",") if part.strip()]
	if isinstance(value, dict):
		value = value.get("name") and [value.get("name")] or []
	if not isinstance(value, (list, tuple)):
		value = [value]

	names = []
	for item in value:
		if isinstance(item, dict):
			item = item.get("name")
		item = cstr(item).strip()
		if item and item not in names:
			names.append(item)
	return names


def _parse_assign(value):
	if not value:
		return []
	if isinstance(value, (list, tuple)):
		return [cstr(v) for v in value]
	try:
		parsed = json.loads(value)
		if isinstance(parsed, list):
			return [cstr(v) for v in parsed]
	except Exception:
		pass
	return [part.strip() for part in cstr(value).replace(",", " ").split() if part.strip()]


def _clean_date(value):
	if value in (None, ""):
		return None
	return getdate(value)


def _clean_datetime(value):
	if value in (None, ""):
		return None
	value = cstr(value).strip().replace("T", " ")
	try:
		return get_datetime(value)
	except Exception:
		frappe.throw(_("Invalid reminder date and time."))


def _get_owned_todo(name, user):
	if not name or not frappe.db.exists("Personal To Do", name):
		frappe.throw(_("To Do task not found."), frappe.DoesNotExistError)
	doc = frappe.get_doc("Personal To Do", name)
	if doc.user != user:
		frappe.throw(_("You can only access your own To Do tasks."), frappe.PermissionError)
	return doc


def _get_owned_list(name, user):
	if not frappe.db.exists("Personal To Do List", name):
		frappe.throw(_("List not found."), frappe.DoesNotExistError)
	doc = frappe.get_doc("Personal To Do List", name)
	if doc.user != user:
		frappe.throw(_("You can only access your own lists."), frappe.PermissionError)
	return doc


def _project_labels():
	labels = {}
	try:
		for row in frappe.get_all("Project", fields=["name", "project_name"]):
			labels[row.name] = row.project_name or row.name
	except Exception:
		pass
	return labels


def _serialize_todo(doc, project_labels=None):
	project = doc.get("project") or ""
	labels = project_labels or {}
	return {
		"name": doc.get("name"),
		"title": doc.get("title") or "",
		"description": doc.get("description") or "",
		"source": doc.get("source") or SOURCE_PERSONAL_TASK,
		"project_task": doc.get("project_task") or "",
		"project": project,
		"project_label": labels.get(project, project),
		"due_date": cstr(doc.get("due_date")) if doc.get("due_date") else "",
		"reminder": cstr(doc.get("reminder")) if doc.get("reminder") else "",
		"important": cint(doc.get("important")),
		"my_day": cint(doc.get("my_day")),
		"my_day_date": cstr(doc.get("my_day_date")) if doc.get("my_day_date") else "",
		"status": doc.get("status") or "Open",
		"completed_on": cstr(doc.get("completed_on")) if doc.get("completed_on") else "",
		"completed_by": doc.get("completed_by") or "",
		"list": doc.get("list") or "",
		"user": doc.get("user") or "",
		"creation": cstr(doc.get("creation")) if doc.get("creation") else "",
		"modified": cstr(doc.get("modified")) if doc.get("modified") else "",
	}


def _serialize_list(doc):
	return {
		"name": doc.get("name"),
		"list_name": doc.get("list_name") or "",
		"description": doc.get("description") or "",
	}


def _readable_projects():
	if not frappe.has_permission("Project", "read"):
		return []
	projects = frappe.get_list(
		"Project",
		fields=["name", "project_name"],
		order_by="name asc",
		limit_page_length=500,
	)
	return [{"name": p.name, "label": p.project_name or p.name} for p in projects]


def _assigned_tasks(user, todo_by_task, project_labels):
	if not frappe.has_permission("Task", "read"):
		return []

	tasks = frappe.get_list(
		"Task",
		filters={"status": ["not in", ["Cancelled", "Template"]]},
		fields=[
			"name",
			"subject",
			"project",
			"status",
			"priority",
			"exp_end_date",
			"completed_on",
			"completed_by",
			"_assign",
			"modified",
		],
		order_by="modified desc",
		limit_page_length=500,
	)
	result = []
	for task in tasks:
		assignees = _parse_assign(task.get("_assign"))
		if user not in assignees:
			continue
		if not frappe.has_permission("Task", ptype="read", doc=task.name, user=user):
			continue
		project = task.project or ""
		result.append(
			{
				"name": task.name,
				"title": task.subject or task.name,
				"project": project,
				"project_label": project_labels.get(project, project),
				"status": task.status or "Open",
				"priority": task.priority or "",
				"due_date": cstr(getdate(task.exp_end_date)) if task.exp_end_date else "",
				"assignees": assignees,
				"todo_name": todo_by_task.get(task.name) or "",
			}
		)
	return result


@frappe.whitelist()
def get_todo_data():
	user = _require_login()
	today_date = today()
	project_labels = _project_labels()

	list_rows = frappe.get_all(
		"Personal To Do List",
		filters={"user": user},
		fields=["name", "list_name", "description"],
		order_by="list_name asc",
	)
	todo_rows = frappe.get_all(
		"Personal To Do",
		filters={"user": user},
		fields=TODO_FIELDS,
		order_by="modified desc",
	)

	tasks = [_serialize_todo(row, project_labels) for row in todo_rows]
	todo_by_task = {t["project_task"]: t["name"] for t in tasks if t["project_task"]}

	lists = []
	for row in list_rows:
		item = _serialize_list(row)
		list_tasks = [t for t in tasks if t["list"] == item["name"]]
		item["count"] = len([t for t in list_tasks if t["status"] != "Completed"])
		item["total_count"] = len(list_tasks)
		lists.append(item)

	return {
		"today": today_date,
		"user": user,
		"tasks": tasks,
		"lists": lists,
		"assigned_tasks": _assigned_tasks(user, todo_by_task, project_labels),
		"projects": _readable_projects(),
		"can_add_existing": frappe.has_permission("Task", "read"),
	}


@frappe.whitelist()
def get_available_tasks(search=None, project=None, assigned_to=None, limit=100):
	user = _require_login()
	if not frappe.has_permission("Task", "read"):
		return {"tasks": [], "assignees": [], "projects": []}

	project_labels = _project_labels()
	tasks = frappe.get_list(
		"Task",
		filters={"status": ["not in", ["Cancelled", "Template"]]},
		fields=[
			"name",
			"subject",
			"project",
			"status",
			"priority",
			"exp_end_date",
			"description",
			"_assign",
			"modified",
		],
		order_by="modified desc",
		limit_page_length=1000,
	)

	existing = frappe.get_all(
		"Personal To Do",
		filters={"user": user, "project_task": ["is", "set"]},
		fields=["name", "project_task"],
	)
	existing_map = {row.project_task: row.name for row in existing}

	search = cstr(search).strip().lower()
	project = cstr(project).strip()
	assigned_to = cstr(assigned_to).strip()

	assignee_names = set()
	candidates = []
	for task in tasks:
		if not frappe.has_permission("Task", ptype="read", doc=task.name, user=user):
			continue
		assignees = _parse_assign(task.get("_assign"))
		assignee_names.update(assignees)
		if project and task.project != project:
			continue
		if search and search not in (task.subject or "").lower() and search not in (task.name or "").lower():
			continue
		if assigned_to and assigned_to not in assignees:
			continue
		candidates.append((task, assignees))

	name_map = {}
	if assignee_names:
		for row in frappe.get_all(
			"User",
			filters={"name": ["in", list(assignee_names)]},
			fields=["name", "full_name"],
		):
			name_map[row.name] = row.full_name or row.name

	projects = _readable_projects()
	result = []
	for task, assignees in candidates[: max(1, min(cint(limit) or 100, 500))]:
		project_name = task.project or ""
		result.append(
			{
				"name": task.name,
				"title": task.subject or task.name,
				"description": task.description or "",
				"project": project_name,
				"project_label": project_labels.get(project_name, project_name),
				"status": task.status or "Open",
				"priority": task.priority or "",
				"due_date": cstr(getdate(task.exp_end_date)) if task.exp_end_date else "",
				"assigned_to": assignees,
				"assigned_labels": [name_map.get(a, a) for a in assignees],
				"todo_name": existing_map.get(task.name) or "",
			}
		)

	return {
		"tasks": result,
		"assignees": [{"name": name, "label": name_map.get(name, name)} for name in sorted(assignee_names)],
		"projects": projects,
	}


@frappe.whitelist()
def add_existing_tasks(tasks, project=None):
	user = _require_login()
	names = _parse_names(tasks)
	if not names:
		frappe.throw(_("Select at least one task."))

	created = []
	skipped = []
	project_labels = _project_labels()

	for name in names:
		if frappe.db.exists("Personal To Do", {"user": user, "project_task": name}):
			skipped.append(name)
			continue

		if not frappe.db.exists("Task", name):
			frappe.throw(_("Project Task {0} not found.").format(name))
		task = frappe.get_doc("Task", name)
		if not frappe.has_permission("Task", ptype="read", doc=task, user=user):
			frappe.throw(
				_("You do not have permission to read Task {0}.").format(name),
				frappe.PermissionError,
			)

		status = task_to_todo_status(task.status) or "Open"
		doc = frappe.get_doc(
			{
				"doctype": "Personal To Do",
				"user": user,
				"source": SOURCE_PROJECT_TASK,
				"project_task": task.name,
				"title": task.subject or task.name,
				"description": task.description or "",
				"project": task.project or project or None,
				"due_date": getdate(task.exp_end_date) if task.exp_end_date else None,
				"status": status,
			}
		)
		doc.insert(ignore_permissions=True)
		created.append(_serialize_todo(doc, project_labels))

	return {"created": created, "skipped": skipped}


@frappe.whitelist()
def create_personal_task(
	title,
	description=None,
	due_date=None,
	reminder=None,
	important=0,
	my_day=0,
	list_name=None,
):
	user = _require_login()
	title = cstr(title).strip()
	if not title:
		frappe.throw(_("Task Title is required."))

	if list_name:
		_get_owned_list(list_name, user)

	my_day = _to_bool(my_day)
	doc = frappe.get_doc(
		{
			"doctype": "Personal To Do",
			"user": user,
			"source": SOURCE_PERSONAL_TASK,
			"title": title,
			"description": cstr(description) or None,
			"due_date": _clean_date(due_date),
			"reminder": _clean_datetime(reminder),
			"important": 1 if _to_bool(important) else 0,
			"my_day": 1 if my_day else 0,
			"my_day_date": today() if my_day else None,
			"status": "Open",
			"list": list_name or None,
		}
	)
	doc.insert(ignore_permissions=True)
	return _serialize_todo(doc, _project_labels())


@frappe.whitelist()
def update_task(name, data=None, **kwargs):
	user = _require_login()
	doc = _get_owned_todo(name, user)

	payload = _parse_json(data, {})
	if not isinstance(payload, dict):
		payload = {}
	for key in (
		"title",
		"description",
		"due_date",
		"reminder",
		"important",
		"my_day",
		"status",
		"list",
	):
		if key in kwargs and key not in payload:
			payload[key] = kwargs[key]

	if "title" in payload:
		title = cstr(payload.get("title")).strip()
		if not title:
			frappe.throw(_("Task Title is required."))
		doc.title = title
	if "description" in payload:
		doc.description = cstr(payload.get("description")).strip() or None
	if "due_date" in payload:
		doc.due_date = _clean_date(payload.get("due_date"))
	if "reminder" in payload:
		doc.reminder = _clean_datetime(payload.get("reminder"))
	if "important" in payload:
		doc.important = 1 if _to_bool(payload.get("important")) else 0
	if "my_day" in payload:
		if _to_bool(payload.get("my_day")):
			doc.my_day = 1
			doc.my_day_date = today()
		else:
			doc.my_day = 0
			doc.my_day_date = None
	if "status" in payload:
		status = cstr(payload.get("status")).strip()
		if status not in TODO_STATUSES:
			frappe.throw(_("Invalid task status."))
		if status != doc.status and doc.status == "Completed" and doc.source == SOURCE_PROJECT_TASK:
			# Reopen permission is validated by the controller as well; check early for a clear error.
			if doc.project_task and frappe.db.exists("Task", doc.project_task):
				task_doc = frappe.get_doc("Task", doc.project_task)
				if not frappe.has_permission("Task", ptype="write", doc=task_doc, user=user):
					frappe.throw(
						_("You do not have permission to reopen this project task."),
						frappe.PermissionError,
					)
		doc.status = status
	if "list" in payload:
		list_name = cstr(payload.get("list")).strip()
		if list_name:
			_get_owned_list(list_name, user)
			doc.list = list_name
		else:
			doc.list = None

	doc.save(ignore_permissions=True)
	return _serialize_todo(doc, _project_labels())


@frappe.whitelist()
def set_my_day(name, value=1):
	user = _require_login()
	doc = _get_owned_todo(name, user)
	if _to_bool(value):
		doc.my_day = 1
		doc.my_day_date = today()
	else:
		doc.my_day = 0
		doc.my_day_date = None
	doc.save(ignore_permissions=True)
	return _serialize_todo(doc, _project_labels())


@frappe.whitelist()
def toggle_important(name, important=None):
	user = _require_login()
	doc = _get_owned_todo(name, user)
	if important is None or important == "":
		doc.important = 0 if cint(doc.important) else 1
	else:
		doc.important = 1 if _to_bool(important) else 0
	doc.save(ignore_permissions=True)
	return _serialize_todo(doc, _project_labels())


@frappe.whitelist()
def set_status(name, status):
	return update_task(name, data={"status": status})


@frappe.whitelist()
def delete_todo(name):
	user = _require_login()
	doc = _get_owned_todo(name, user)
	frappe.delete_doc("Personal To Do", doc.name, ignore_permissions=True)
	return {"deleted": doc.name}


@frappe.whitelist()
def create_list(list_name, description=None):
	user = _require_login()
	list_name = cstr(list_name).strip()
	if not list_name:
		frappe.throw(_("List Name is required."))
	doc = frappe.get_doc(
		{
			"doctype": "Personal To Do List",
			"user": user,
			"list_name": list_name,
			"description": cstr(description).strip() or None,
		}
	)
	doc.insert(ignore_permissions=True)
	return _serialize_list(doc)


@frappe.whitelist()
def rename_list(name, list_name, description=None):
	user = _require_login()
	doc = _get_owned_list(name, user)
	list_name = cstr(list_name).strip()
	if not list_name:
		frappe.throw(_("List Name is required."))
	doc.list_name = list_name
	if description is not None:
		doc.description = cstr(description).strip() or None
	doc.save(ignore_permissions=True)
	return _serialize_list(doc)


@frappe.whitelist()
def delete_list(name):
	user = _require_login()
	doc = _get_owned_list(name, user)
	frappe.db.sql(
		"update `tabPersonal To Do` set `list`=null where `user`=%s and `list`=%s",
		(user, doc.name),
	)
	frappe.delete_doc("Personal To Do List", doc.name, ignore_permissions=True)
	return {"deleted": doc.name}


@frappe.whitelist()
def move_task_to_list(task, list_name=None):
	user = _require_login()
	doc = _get_owned_todo(task, user)
	list_name = cstr(list_name).strip()
	if list_name:
		_get_owned_list(list_name, user)
		doc.list = list_name
	else:
		doc.list = None
	doc.save(ignore_permissions=True)
	return _serialize_todo(doc, _project_labels())
