const TASKS_FIELD = "tasks_html";
const TAB_CLASS = "project-tasks-tab";
const STYLE_ID = "project-tasks-tab-style";

// ERPNext's Task quick-add row calls frappe.bold(); Frappe v16 exposes it on frappe.utils.
if (!frappe.bold) {
	frappe.bold = frappe.utils.bold;
}

frappe.ui.form.on("Project", {
	refresh(frm) {
		render_project_tasks(frm);
		update_project_footer(frm);
		setTimeout(() => update_project_footer(frm), 0);
	},
	on_tab_change(frm) {
		update_project_footer(frm);
	},
});

function is_tasks_tab_active(frm) {
	const active_link =
		frm.layout &&
		frm.layout.tab_link_container &&
		frm.layout.tab_link_container.find(".nav-link.active")[0];
	if (active_link) {
		return active_link.getAttribute("data-fieldname") === "tasks_tab";
	}
	const tab = frm.get_active_tab && frm.get_active_tab();
	return Boolean(tab && tab.df && tab.df.fieldname === "tasks_tab");
}

function update_project_footer(frm) {
	if (!frm.footer || !frm.footer.wrapper) return;
	frm.footer.wrapper.toggleClass("hide", is_tasks_tab_active(frm));
}

function add_tab_styles() {
	if (document.getElementById(STYLE_ID)) return;
	frappe.dom.set_style(
		`
		.${TAB_CLASS} .page-head {
			position: static;
			background: transparent;
			border-bottom: none;
		}
		.${TAB_CLASS} .page-head .container,
		.${TAB_CLASS} .page-body {
			width: 100%;
			max-width: none;
			padding-left: 0;
			padding-right: 0;
		}
		.${TAB_CLASS} .page-head-content {
			height: auto;
			padding: 4px 0 8px;
			justify-content: flex-end !important;
		}
		.${TAB_CLASS} .page-title,
		.${TAB_CLASS} .layout-side-section {
			display: none;
		}
		body[data-route^="Form"] .${TAB_CLASS} .layout-main-section-wrapper {
			width: 100%;
			flex: 1 1 100%;
		}
		.${TAB_CLASS} .page-form {
			background: transparent;
			padding-left: 0;
			padding-right: 0;
		}
		.${TAB_CLASS} .frappe-list {
			margin: 0;
		}
		.${TAB_CLASS} .result-container {
			max-height: 65vh;
			overflow-y: auto;
		}
		.${TAB_CLASS} .list-skeleton {
			display: none !important;
		}
		`,
		STYLE_ID
	);
}

class ProjectTaskListView extends frappe.views.ListView {
	setup_defaults() {
		this.page_title = __("Task");
		super.setup_defaults();
		// Always scope this list to the current project and ignore saved Task list filters.
		this.filters = [[this.doctype, "project", "=", this.project]];
	}

	set_title() {}

	setup_view_menu() {}

	setup_list_filter_by() {
		return Promise.resolve();
	}

	hide_sidebar() {}

	setup_resize_handler() {}

	show_skeleton() {}

	hide_skeleton() {}

	set_result_height() {}

	setup_realtime_updates() {}

	update_url_with_filters() {}

	save_view_user_settings() {}

	before_refresh() {
		this._pending_initial_header = true;
		return Promise.resolve();
	}

	before_render() {
		this.settings.before_render && this.settings.before_render();
	}

	make_new_doc() {
		frappe.new_doc("Task", { project: this.project });
	}

	get_filters_for_args() {
		const filters = super
			.get_filters_for_args()
			.filter((f) => !(f[0] === this.doctype && f[1] === "project"));
		filters.push([this.doctype, "project", "=", this.project]);
		return filters;
	}

	get_no_result_message() {
		const actions = [];
		if (this.can_create && !frappe.boot.read_only) {
			actions.push({ label: __("Add Task"), icon: "plus", css_class: "btn-new-doc" });
		}
		return frappe.ui.empty_state.html({
			icon: "list",
			title: __("No tasks for this project"),
			description: __("Create a task for this project."),
			actions,
		});
	}

	async setup_view() {
		await super.setup_view();
		this.lock_project_filter();
	}

	refresh(refresh_header = false) {
		return Promise.resolve(super.refresh(refresh_header)).then(() => {
			this.lock_project_filter();
			this.prepare_quick_add_project();
		});
	}

	lock_project_filter() {
		const field = this.page && this.page.fields_dict && this.page.fields_dict.project;
		if (!field) return;
		if (field.get_value() !== this.project) {
			field.set_value(this.project);
		}
		const $input = field.$input && field.$input.length
			? field.$input
			: field.$wrapper && field.$wrapper.find("input");
		if ($input && $input.length) {
			$input.prop("readonly", true).attr("title", __("Filtered by this project"));
		}
	}

	setup_events() {
		super.setup_events();
		if (this._quick_add_observer || !this.$frappe_list) return;
		this._quick_add_observer = new MutationObserver(() =>
			this.prepare_quick_add_project()
		);
		this._quick_add_observer.observe(this.$frappe_list[0], {
			childList: true,
			subtree: true,
		});
	}

	prepare_quick_add_project() {
		if (!this.$frappe_list) return;
		const $row = this.$frappe_list.find(".quick-add-task.is-editing");
		if (!$row.length) return;
		const $project = $row.find(".quick-add-control[name='project']");
		if ($project.length) {
			if ($project.val() !== this.project) {
				$project.val(this.project);
			}
			$project.prop("readonly", true).attr("title", __("Project is fixed for this tab"));
		} else if (!$row.find("input[type='hidden'][name='project']").length) {
			$row.append($("<input type='hidden' name='project'>").val(this.project));
		}
	}
}

function render_project_tasks(frm) {
	const field = frm.fields_dict[TASKS_FIELD];
	if (!field) return;

	const $wrapper = field.$wrapper;

	if (!frappe.model.can_read("Task")) {
		$wrapper.html(
			`<div class="text-muted">${__("You do not have permission to view tasks.")}</div>`
		);
		frm._project_tasks_list = null;
		return;
	}

	if (frm.is_new()) {
		$wrapper.html(
			`<div class="text-muted">${__("Save the project to see its tasks.")}</div>`
		);
		frm._project_tasks_list = null;
		return;
	}

	const project = frm.doc.name;
	const current = frm._project_tasks_list;

	if (current && current.project === project && $wrapper.find(`.${TAB_CLASS}`).length) {
		current.refresh();
		return;
	}

	add_tab_styles();
	$wrapper.html(`<div class="${TAB_CLASS}"></div>`);
	const $container = $wrapper.find(`.${TAB_CLASS}`);
	build_task_list(frm, $container, project);
}

function build_task_list(frm, $container, project) {
	const route = frappe.get_route_str();
	const existing_page = frappe.ui.pages[route];

	const page = new frappe.ui.Page({
		parent: $container[0],
		single_column: true,
		hide_sidebar: true,
	});
	// Page registers itself against the current route; restore the Project form page.
	frappe.ui.pages[route] = existing_page;

	const parent = $container[0];
	parent.page = page;

	const list = new ProjectTaskListView({
		doctype: "Task",
		parent,
		project,
	});

	frm._project_tasks_list = list;
}
