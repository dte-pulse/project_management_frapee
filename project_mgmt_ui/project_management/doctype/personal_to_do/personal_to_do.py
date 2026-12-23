# Copyright (c) 2026, Freebuff and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint, getdate, now_datetime, today

from project_mgmt_ui.todo.sync import sync_personal_todo_to_task, task_to_todo_status

TODO_STATUSES = ("Open", "In Progress", "Completed")


class PersonalToDo(Document):
	def before_insert(self):
		if not self.user:
			self.user = frappe.session.user
		if (
			frappe.session.user != "Administrator"
			and not frappe.flags.get("personal_todo_system_insert")
			and self.user != frappe.session.user
		):
			frappe.throw(_("You can only create your own To Do tasks."), frappe.PermissionError)

	def validate(self):
		self._old_status = None if self.is_new() else self.get_db_value("status")
		self._old_reminder = None if self.is_new() else self.get_db_value("reminder")

		if not self.user:
			self.user = frappe.session.user
		if self.is_new():
			if (
				frappe.session.user != "Administrator"
				and not frappe.flags.get("personal_todo_system_insert")
				and self.user != frappe.session.user
			):
				frappe.throw(_("You can only create your own To Do tasks."), frappe.PermissionError)
		else:
			old_user = self.get_db_value("user")
			if old_user and self.user != old_user:
				frappe.throw(_("The task owner cannot be changed."), frappe.PermissionError)

		self.title = (self.title or "").strip()
		if self.source not in ("Personal Task", "Project Task"):
			frappe.throw(_("Invalid task source."))

		if self.source == "Personal Task":
			self.project_task = None
			self.project = None
		else:
			if not self.project_task:
				frappe.throw(_("Select a Project Task."))
			task = frappe.db.get_value(
				"Task",
				self.project_task,
				["subject", "description", "project", "exp_end_date", "status"],
				as_dict=True,
			)
			if not task:
				frappe.throw(_("Project Task {0} not found.").format(self.project_task))
			if not self.title:
				self.title = task.subject or task.name
			if not self.description:
				self.description = task.description or ""
			if not self.project:
				self.project = task.project
			if not self.due_date and task.exp_end_date:
				self.due_date = getdate(task.exp_end_date)
			if self.is_new() and not self.status:
				self.status = task_to_todo_status(task.status) or "Open"

			filters = {"user": self.user, "project_task": self.project_task}
			if not self.is_new():
				filters["name"] = ["!=", self.name]
			if frappe.db.exists("Personal To Do", filters):
				frappe.throw(_("This task is already in your To Do."))

		if not self.title:
			frappe.throw(_("Task Title is required."))

		if self.status not in TODO_STATUSES:
			frappe.throw(_("Invalid task status."))

		if self.list:
			list_owner = frappe.db.get_value("Personal To Do List", self.list, "user")
			if not list_owner or list_owner != self.user:
				frappe.throw(_("List {0} does not belong to you.").format(self.list))

		# Completion details and reopen permission.
		if self.status == "Completed":
			if not self.completed_on:
				self.completed_on = now_datetime()
			if not self.completed_by:
				self.completed_by = self.user
		else:
			if self._old_status == "Completed":
				self._check_reopen_permission()
			self.completed_on = None
			self.completed_by = None

		# My Day is tied to the date it was selected for.
		if self.my_day:
			if not self.my_day_date or (self.is_new() and self.my_day_date != today()):
				self.my_day_date = today()
		else:
			self.my_day_date = None

		# Reset reminder notification when the reminder changes.
		if not self.reminder:
			self.reminder_notified = 0
		elif self.is_new() or self.reminder != self._old_reminder:
			self.reminder_notified = 0

	def _check_reopen_permission(self):
		if self.source != "Project Task" or not self.project_task:
			return
		if not frappe.db.exists("Task", self.project_task):
			return
		task = frappe.get_doc("Task", self.project_task)
		if not frappe.has_permission("Task", ptype="write", doc=task, user=self.user):
			frappe.throw(
				_("You do not have permission to reopen this project task."),
				frappe.PermissionError,
			)

	def on_update(self):
		if self._old_status and self._old_status != self.status:
			sync_personal_todo_to_task(self, self._old_status)
