app_name = "project_mgmt_ui"
app_title = "Project Management"
app_publisher = "Freebuff"
app_description = "Project-only front door for ERPNext"
app_email = "admin@example.com"
app_license = "mit"

# Apps
# ------------------

required_apps = ["erpnext", "hrms"]

# Each item in the list will be shown as an app in the apps page
add_to_apps_screen = [
	{
		"name": "project_mgmt_ui",
		"logo": "/assets/project_mgmt_ui/images/project-management-logo.svg",
		"title": "Project Management",
		"route": "/desk/project-management",
		"has_permission": "project_mgmt_ui.check_app_permission",
		"sequence_id": 3,
	}
]

# The dock, the rail down the left of the desk, is a document rather than a hook. Author it in
# Manage Dock on a developer-mode site and press Export to App, and it is written to
# `project_mgmt_ui/dock/project_mgmt_ui/project_mgmt_ui.json` for git to carry. An app that ships none has no
# rail: its sidebar gets a switcher in the header instead.
#
# A companion app, one that extends a host app rather than standing on its own, says so with
# `mount_on` on that same record, and its entries are appended to the host's rail. Mounting keeps
# the companion off the apps screen, so it takes precedence over any add_to_apps_screen above.

# Includes in <head>
# ------------------

# include js, css files in header of desk.html
# app_include_css = "/assets/project_mgmt_ui/css/project_mgmt_ui.css"
# app_include_js = "/assets/project_mgmt_ui/js/project_mgmt_ui.js"

# Keep PM routes (for example Task forms opened from a Project or To Do page) inside the
# Project Management shell instead of switching to ERPNext's Projects shell.
app_include_js = "/assets/project_mgmt_ui/js/pm_shell.js"

# include js, css files in header of web template
# web_include_css = "/assets/project_mgmt_ui/css/project_mgmt_ui.css"
# web_include_js = "/assets/project_mgmt_ui/js/project_mgmt_ui.js"

# include custom scss in every website theme (without file extension ".scss")
# website_theme_scss = "project_mgmt_ui/public/scss/website"

# include js, css files in header of web form
# webform_include_js = {"doctype": "public/js/doctype.js"}
# webform_include_css = {"doctype": "public/css/doctype.css"}

# include js in page
# page_js = {"page" : "public/js/file.js"}

# include js in doctype views
# doctype_js = {"doctype" : "public/js/doctype.js"}
# doctype_list_js = {"doctype" : "public/js/doctype_list.js"}
# doctype_kanban_js = {"doctype" : "public/js/doctype_kanban.js"}
# doctype_tree_js = {"doctype" : "public/js/doctype_tree.js"}
# doctype_calendar_js = {"doctype" : "public/js/doctype_calendar.js"}

# Svg Icons
# ------------------
# include app icons in desk
# app_include_icons = "project_mgmt_ui/public/icons.svg"

# Home Pages
# ----------

# application home page (will override Website Settings)
# home_page = "login"

# website user home page (by Role)
# role_home_page = {
# 	"Role": "home_page"
# }

# Generators
# ----------

# automatically create page for each record of this doctype
# website_generators = ["Web Page"]

# automatically load and sync documents of this doctype from downstream apps
# importable_doctypes = [doctype_1]

# Jinja
# ----------

# add methods and filters to jinja environment
# jinja = {
# 	"methods": "project_mgmt_ui.utils.jinja_methods",
# 	"filters": "project_mgmt_ui.utils.jinja_filters"
# }

# Installation
# ------------

# before_install = "project_mgmt_ui.install.before_install"
# after_install = "project_mgmt_ui.install.after_install"

# Uninstallation
# ------------

# before_uninstall = "project_mgmt_ui.uninstall.before_uninstall"
# after_uninstall = "project_mgmt_ui.uninstall.after_uninstall"

# Integration Setup
# ------------------
# To set up dependencies/integrations with other apps
# Name of the app being installed is passed as an argument

# before_app_install = "project_mgmt_ui.utils.before_app_install"
# after_app_install = "project_mgmt_ui.utils.after_app_install"

# Integration Cleanup
# -------------------
# To clean up dependencies/integrations with other apps
# Name of the app being uninstalled is passed as an argument

# before_app_uninstall = "project_mgmt_ui.utils.before_app_uninstall"
# after_app_uninstall = "project_mgmt_ui.utils.after_app_uninstall"

# Build
# ------------------
# To hook into the build process

# after_build = "project_mgmt_ui.build.after_build"

# To hook into the build process of other apps
# The list of apps being built is passed as an argument

# after_app_build = "project_mgmt_ui.build.after_app_build"

# Desk Notifications
# ------------------
# See frappe.core.notifications.get_notification_config

# notification_config = "project_mgmt_ui.notifications.get_notification_config"

# Awesome Bar
# -----------
# Extra search results: list of dicts with label, description, route, index.
# route: ["List", "ToDo"], "/desk/docs/some/page", or "https://example.com"
# awesomebar_search = ["project_mgmt_ui.search.awesomebar_results"]

# Permissions
# -----------
# Permissions evaluated in scripted ways

# permission_query_conditions = {
# 	"Event": "frappe.desk.doctype.event.event.get_permission_query_conditions",
# }
#
# has_permission = {
# 	"Event": "frappe.desk.doctype.event.event.has_permission",
# }

# Document Events
# ---------------
# Hook on document methods and events

# doc_events = {
# 	"*": {
# 		"on_update": "method",
# 		"on_cancel": "method",
# 		"on_trash": "method"
# 	}
# }

# Scheduled Tasks
# ---------------

# scheduler_events = {
# 	"all": [
# 		"project_mgmt_ui.tasks.all"
# 	],
# 	"daily": [
# 		"project_mgmt_ui.tasks.daily"
# 	],
# 	"hourly": [
# 		"project_mgmt_ui.tasks.hourly"
# 	],
# 	"weekly": [
# 		"project_mgmt_ui.tasks.weekly"
# 	],
# 	"monthly": [
# 		"project_mgmt_ui.tasks.monthly"
# 	],
# }

# Testing
# -------

# before_tests = "project_mgmt_ui.install.before_tests"

# Extend DocType Class
# ------------------------------
#
# Specify custom mixins to extend the standard doctype controller.
# extend_doctype_class = {
# 	"Task": "project_mgmt_ui.custom.task.CustomTaskMixin"
# }

# Overriding Methods
# ------------------------------
#
# override_whitelisted_methods = {
# 	"frappe.desk.doctype.event.event.get_events": "project_mgmt_ui.event.get_events"
# }
#
# each overriding function accepts a `data` argument;
# generated from the base implementation of the doctype dashboard,
# along with any modifications made in other Frappe apps
# override_doctype_dashboards = {
# 	"Task": "project_mgmt_ui.task.get_dashboard_data"
# }

# exempt linked doctypes from being automatically cancelled
#
# auto_cancel_exempted_doctypes = ["Auto Repeat"]

# Ignore links to specified DocTypes when deleting documents
# -----------------------------------------------------------

# ignore_links_on_delete = ["Communication", "ToDo"]

# Request Events
# ----------------
# before_request = ["project_mgmt_ui.utils.before_request"]
# after_request = ["project_mgmt_ui.utils.after_request"]

# Job Events
# ----------
# before_job = ["project_mgmt_ui.utils.before_job"]
# after_job = ["project_mgmt_ui.utils.after_job"]

# User Data Protection
# --------------------

# user_data_fields = [
# 	{
# 		"doctype": "{doctype_1}",
# 		"filter_by": "{filter_by}",
# 		"redact_fields": ["{field_1}", "{field_2}"],
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_2}",
# 		"filter_by": "{filter_by}",
# 		"partial": 1,
# 	},
# 	{
# 		"doctype": "{doctype_3}",
# 		"strict": False,
# 	},
# 	{
# 		"doctype": "{doctype_4}"
# 	}
# ]

# Authentication and authorization
# --------------------------------

# auth_hooks = [
# 	"project_mgmt_ui.auth.validate"
# ]

# on_social_login = "project_mgmt_ui.auth.on_social_login"

# Automatically update python controller files with type annotations for this app.
# export_python_type_annotations = True

# default_log_clearing_doctypes = {
# 	"Logging DocType Name": 30  # days to retain logs
# }

# Translation
# ------------
# List of apps whose translatable strings should be excluded from this app's translations.
# ignore_translatable_strings_from = []


# Project Bucket and Task Repeat customizations
fixtures = [
	{
		"dt": "Custom Field",
		"filters": [
			[
				"name",
				"in",
				[
					"Task-bucket_select",
					"Task-bucket",
					"Task-sb_repeat",
					"Task-repeat",
					"Task-is_recurring",
					"Task-recurrence",
					"Task-recurrence_source",
					"Project-tasks_tab",
					"Project-details_tab",
					"Project-tasks_html",
				],
			]
		],
	},
	{
		"dt": "Property Setter",
		"filters": [
			[
				"doc_type",
				"=",
				"Task",
			],
			[
				"field_name",
				"=",
				"exp_end_date",
			],
			[
				"property",
				"=",
				"label",
			],
		],
	},
	{
		"dt": "Number Card",
		"filters": [
			[
				"name",
				"in",
				[
					"PM Open Projects",
					"PM Non Completed Tasks",
					"PM Timesheet Working Hours",
				],
			],
		],
	},
	{
		"dt": "Dashboard Chart",
		"filters": [
			[
				"name",
				"in",
				[
					"PM Project Summary",
				],
			],
		],
	},
	{
		"dt": "Dashboard",
		"filters": [
			[
				"name",
				"in",
				[
					"PM Project Dashboard",
				],
			],
		],
	},
]

doctype_js = {
	"Task": "public/js/task.js",
	"Project": "public/js/project.js",
}

doc_events = {
	"Task": {
		"validate": "project_mgmt_ui.recurrence.task_hooks.validate_task",
		"after_insert": "project_mgmt_ui.recurrence.task_hooks.sync_task_recurrence",
		"on_update": [
			"project_mgmt_ui.recurrence.task_hooks.sync_task_recurrence",
			"project_mgmt_ui.todo.sync.sync_task_to_personal_todos",
		],
	},
	"ToDo": {
		"after_insert": "project_mgmt_ui.todo.sync.sync_assignment_to_personal_todo",
		"on_update": "project_mgmt_ui.todo.sync.sync_assignment_to_personal_todo",
	},
}

permission_query_conditions = {
	"Personal To Do": "project_mgmt_ui.todo.permissions.personal_todo_query",
	"Personal To Do List": "project_mgmt_ui.todo.permissions.personal_todo_list_query",
}

has_permission = {
	"Personal To Do": "project_mgmt_ui.todo.permissions.personal_todo_has_permission",
	"Personal To Do List": "project_mgmt_ui.todo.permissions.personal_todo_list_has_permission",
}

scheduler_events = {
	"cron": {
		"0/5 * * * *": [
			"project_mgmt_ui.todo.reminders.send_due_reminders",
		],
	},
	"daily": [
		"project_mgmt_ui.recurrence.scheduler.create_due_tasks",
	],
}
