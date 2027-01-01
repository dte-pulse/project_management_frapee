// Keep the Project Management shell for entities that PM shows even when the entity's
// DocType belongs to ERPNext or HRMS. For example, a Task form is owned by ERPNext's
// "Projects" module; without this, opening a Task from a Project or the To Do page jumps
// from Project Management to the ERPNext shell.
(() => {
	const PM_SHELL = "Project Management";
	const PM_ENTITIES = new Set([
		"Task",
		"Project",
		"Timesheet",
		"Project Bucket",
		"Personal To Do",
		"Personal To Do List",
		"Task Recurrence",
		"Activity Type",
		"Activity Cost",
		"Project Type",
		"Task Type",
		"Project Template",
		"Project Update",
		"Projects Settings",
		"PM Project Dashboard",
		"PM Project Summary",
		"PM Timesheet Billing Summary",
		"PM Daily Timesheet Summary",
		"PM Delayed Tasks Summary",
		"PM Project wise Stock Tracking",
	]);

	frappe.provide("frappe.ui");

	const install = () => {
		const Sidebar = frappe.ui && frappe.ui.Sidebar;
		if (!Sidebar || !Sidebar.prototype || Sidebar.prototype.__pm_shell_patched) {
			return;
		}
		const original_shell_can_show = Sidebar.prototype.shell_can_show;
		Sidebar.prototype.shell_can_show = function (shell, route, options) {
			if (shell === PM_SHELL) {
				const entity = this.entity_from_route(route);
				if (entity && PM_ENTITIES.has(entity)) {
					return true;
				}
			}
			return original_shell_can_show
				? original_shell_can_show.call(this, shell, route, options)
				: false;
		};
		Sidebar.prototype.__pm_shell_patched = true;
	};

	if (frappe.ui && frappe.ui.Sidebar) {
		install();
	} else {
		document.addEventListener("DOMContentLoaded", install);
		setTimeout(install, 0);
		setTimeout(install, 500);
	}
})();
