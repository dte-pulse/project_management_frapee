import frappe
from frappe.utils import now_datetime


def send_due_reminders():
	"""Create in-app notifications for Personal To Do reminders that are due."""
	now = now_datetime()
	todos = frappe.get_all(
		"Personal To Do",
		filters=[
			["reminder", "is", "set"],
			["reminder", "<=", now],
			["reminder_notified", "=", 0],
			["status", "!=", "Completed"],
		],
		fields=["name", "title", "description", "user", "due_date", "reminder"],
	)

	for todo in todos:
		content = f"<p>{frappe.utils.escape_html(todo.title or '')}</p>"
		if todo.description:
			content += f"<p>{frappe.utils.escape_html(todo.description)}</p>"

		frappe.get_doc(
			{
				"doctype": "Notification Log",
				"subject": f"Reminder: {todo.title}",
				"email_content": content,
				"for_user": todo.user,
				"type": "Alert",
				"document_type": "Personal To Do",
				"document_name": todo.name,
			}
		).insert(ignore_permissions=True)

		frappe.db.set_value("Personal To Do", todo.name, "reminder_notified", 1, update_modified=False)
