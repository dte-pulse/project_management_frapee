# Copyright (c) 2026, Freebuff and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class PersonalToDoList(Document):
	def validate(self):
		self.list_name = (self.list_name or "").strip()
		if not self.list_name:
			frappe.throw(_("List Name is required."))
		if not self.user:
			self.user = frappe.session.user

		if self.is_new():
			if frappe.session.user != "Administrator" and self.user != frappe.session.user:
				frappe.throw(_("You can only create your own lists."), frappe.PermissionError)
		else:
			old_user = self.get_db_value("user")
			if old_user and self.user != old_user:
				frappe.throw(_("The list owner cannot be changed."), frappe.PermissionError)

		filters = {"user": self.user, "list_name": self.list_name}
		if not self.is_new():
			filters["name"] = ["!=", self.name]
		if frappe.db.exists("Personal To Do List", filters):
			frappe.throw(_("You already have a list named {0}.").format(self.list_name))
