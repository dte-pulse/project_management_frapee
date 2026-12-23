import frappe


def _user_condition(user, doctype):
	user = user or frappe.session.user
	table = f"`tab{doctype}`"
	return f"{table}.`user` = {frappe.db.escape(user)}"


def personal_todo_query(user=None, doctype="Personal To Do"):
	return _user_condition(user, "Personal To Do")


def personal_todo_list_query(user=None, doctype="Personal To Do List"):
	return _user_condition(user, "Personal To Do List")


def personal_todo_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	return doc.get("user") == user


def personal_todo_list_has_permission(doc, ptype=None, user=None, debug=False):
	user = user or frappe.session.user
	return doc.get("user") == user
