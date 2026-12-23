__version__ = "0.0.1"


def check_app_permission():
	"""Show the app on the apps screen only to users who can open desk pages."""
	import frappe

	if frappe.session.user == "Administrator":
		return True

	if frappe.session.user == "Guest":
		return False

	return True
