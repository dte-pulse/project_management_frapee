frappe.pages["my-todo"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({
		parent: wrapper,
		title: __("To Do"),
		single_column: true,
	});

	if (frappe.personal_to_do_page && frappe.personal_to_do_page.date_timer) {
		clearInterval(frappe.personal_to_do_page.date_timer);
	}

	frappe.personal_to_do_page = new PersonalToDoPage(page);
	frappe.personal_to_do_page.init();
};

const PTD_ICONS = {
	sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
	star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
	calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
	user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
	list: '<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
	check: '<polyline points="20 6 9 17 4 12"/>',
	circleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
	trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
	edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
	plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
	close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
	folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
	bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
};

class PersonalToDoPage {
	constructor(page) {
		this.page = page;
		this.state = {
			today: frappe.datetime.get_today(),
			user: "",
			tasks: [],
			lists: [],
			assigned_tasks: [],
			projects: [],
			can_add_existing: false,
			view: "my_day",
			planned_filter: "today",
			selected_task: null,
		};
		this.$modal = null;
		this._existing_selected = new Set();
		this._existing_seq = 0;
		this._existing_filters = { search: "", project: "", assigned_to: "" };
		this._load_seq = 0;
		this.date_timer = null;
	}

	init() {
		this.$container = $('<div class="ptd-page"></div>').appendTo(this.page.main);
		this.inject_styles();
		this.bind_events();
		this.render_skeleton();
		this.load_data();
		this.start_date_watcher();
	}

	api(method, args) {
		return Promise.resolve(
			frappe
				.call({
					method:
						"project_mgmt_ui.project_management.page.my_todo.my_todo." + method,
					args: args || {},
				})
				.then((r) => r.message)
		);
	}

	render_skeleton() {
		this.$container.html(`
			<div class="ptd-shell">
				<aside class="ptd-sidebar"></aside>
				<main class="ptd-main">
					<div class="ptd-body"><div class="ptd-loading">${__("Loading...")}</div></div>
				</main>
				<aside class="ptd-detail" hidden></aside>
			</div>
		`);
	}

	start_date_watcher() {
		this.date_timer = setInterval(() => {
			const today = frappe.datetime.get_today();
			if (today !== this.state.today) {
				this.state.today = today;
				this.load_data({ silent: true });
			}
		}, 30000);

		$(window).on("focus.ptd", () => {
			const today = frappe.datetime.get_today();
			if (today !== this.state.today) {
				this.state.today = today;
				this.load_data({ silent: true });
			}
		});
	}

	icon(name) {
		const body = PTD_ICONS[name] || PTD_ICONS.list;
		return `<svg class="ptd-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
	}

	escape_html(value) {
		return String(value == null ? "" : value)
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			.replace(/>/g, "&gt;")
			.replace(/"/g, "&quot;")
			.replace(/'/g, "&#39;");
	}

	get_error_message(err) {
		if (!err) return __("Something went wrong.");
		if (typeof err === "string") return err;
		if (err.message) return err.message;
		if (err._server_messages) {
			try {
				const messages = JSON.parse(err._server_messages);
				return messages
					.map((msg) => {
						try {
							return JSON.parse(msg).message || msg;
						} catch (e) {
							return msg;
						}
					})
					.join(" ");
			} catch (e) {
				// ignore parse error
			}
		}
		return __("Something went wrong.");
	}

	show_error(err) {
		frappe.show_alert({ message: this.get_error_message(err), indicator: "red" });
	}

	format_due(date_str) {
		if (!date_str) return "";
		const today = this.state.today;
		const tomorrow = frappe.datetime.add_days(today, 1);
		if (date_str === today) return __("Today");
		if (date_str === tomorrow) return __("Tomorrow");
		const date = moment(date_str, "YYYY-MM-DD");
		if (String(date.year()) !== String(moment(today, "YYYY-MM-DD").year())) {
			return date.format("DD MMM YYYY");
		}
		return date.format("DD MMM");
	}

	format_datetime(value) {
		if (!value) return "";
		return moment(value, "YYYY-MM-DD HH:mm:ss").format("DD MMM YYYY, HH:mm");
	}

	format_reminder_input(value) {
		if (!value) return "";
		return String(value).replace(" ", "T").slice(0, 16);
	}

	open_tasks() {
		return this.state.tasks.filter((t) => t.status !== "Completed");
	}

	completed_tasks() {
		return this.state.tasks.filter((t) => t.status === "Completed");
	}

	my_day_tasks() {
		return this.open_tasks().filter(
			(t) => t.my_day && t.my_day_date === this.state.today
		);
	}

	important_tasks() {
		return this.open_tasks().filter((t) => t.important);
	}

	planned_base_tasks() {
		return this.open_tasks().filter((t) => t.due_date);
	}

	list_tasks(list_name) {
		return this.open_tasks().filter((t) => t.list === list_name);
	}

	current_list_name() {
		return this.state.view.startsWith("list:") ? this.state.view.slice(5) : null;
	}

	get_list_label(name) {
		const list = this.state.lists.find((l) => l.name === name);
		return list ? list.list_name : "";
	}

	get_view_meta() {
		const view = this.state.view;
		const today_label = moment(this.state.today, "YYYY-MM-DD").format("dddd, D MMMM");
		if (view === "my_day") {
			return { title: __("My Day"), subtitle: today_label, icon: "sun" };
		}
		if (view === "important") {
			return {
				title: __("Important"),
				subtitle: __("Tasks you marked as important"),
				icon: "star",
			};
		}
		if (view === "planned") {
			return {
				title: __("Planned"),
				subtitle: __("Tasks with due dates"),
				icon: "calendar",
			};
		}
		if (view === "assigned") {
			return {
				title: __("Assigned to Me"),
				subtitle: __("Project tasks assigned to you"),
				icon: "user",
			};
		}
		if (view === "completed") {
			return {
				title: __("Completed"),
				subtitle: __("Finished tasks"),
				icon: "circleCheck",
			};
		}
		const list_name = this.current_list_name();
		const list = this.state.lists.find((l) => l.name === list_name);
		return {
			title: list ? list.list_name : __("List"),
			subtitle: (list && list.description) || __("Custom list"),
			icon: "folder",
		};
	}

	get_view_tasks() {
		const view = this.state.view;
		let tasks = [];
		if (view === "my_day") {
			tasks = this.my_day_tasks();
			tasks = tasks.slice().sort((a, b) => {
				if (a.important !== b.important) return b.important - a.important;
				return this.compare_by_due(a, b);
			});
		} else if (view === "important") {
			tasks = this.important_tasks().slice().sort((a, b) => this.compare_by_due(a, b));
		} else if (view === "planned") {
			tasks = this.planned_base_tasks();
			const today = this.state.today;
			const tomorrow = frappe.datetime.add_days(today, 1);
			if (this.state.planned_filter === "today") {
				tasks = tasks.filter((t) => t.due_date <= today);
			} else if (this.state.planned_filter === "tomorrow") {
				tasks = tasks.filter((t) => t.due_date === tomorrow);
			} else {
				tasks = tasks.filter((t) => t.due_date > tomorrow);
			}
			tasks = tasks.slice().sort((a, b) => this.compare_by_due(a, b));
		} else if (view === "completed") {
			tasks = this.completed_tasks()
				.slice()
				.sort((a, b) => String(b.completed_on || "").localeCompare(String(a.completed_on || "")));
		} else if (view.startsWith("list:")) {
			tasks = this.list_tasks(this.current_list_name())
				.slice()
				.sort((a, b) => this.compare_by_due(a, b));
		}
		return tasks;
	}

	compare_by_due(a, b) {
		const da = a.due_date || "9999-12-31";
		const db = b.due_date || "9999-12-31";
		const cmp = String(da).localeCompare(String(db));
		if (cmp !== 0) return cmp;
		return String(a.title || "").localeCompare(String(b.title || ""));
	}

	load_data(opts) {
		opts = opts || {};
		const seq = ++this._load_seq;
		if (!opts.silent) {
			this.$container.find(".ptd-body").html(
				`<div class="ptd-loading">${__("Loading...")}</div>`
			);
		}
		return this.api("get_todo_data")
			.then((data) => {
				if (seq !== this._load_seq || !data) return;
				this.state.today = data.today || this.state.today;
				this.state.user = data.user || "";
				this.state.tasks = data.tasks || [];
				this.state.lists = data.lists || [];
				this.state.assigned_tasks = data.assigned_tasks || [];
				this.state.projects = data.projects || [];
				this.state.can_add_existing = !!data.can_add_existing;

				if (this.state.view.startsWith("list:")) {
					const name = this.current_list_name();
					if (!this.state.lists.find((l) => l.name === name)) {
						this.state.view = "my_day";
					}
				}
				if (this.state.selected_task) {
					const exists = this.state.tasks.find(
						(t) => t.name === this.state.selected_task
					);
					if (!exists) this.state.selected_task = null;
				}
				this.render_all();
			})
			.catch((err) => {
				if (seq !== this._load_seq) return;
				this.$container
					.find(".ptd-body")
					.html(
						`<div class="ptd-error">${this.escape_html(
							this.get_error_message(err)
						)}</div>`
					);
			});
	}

	render_all() {
		this.render_sidebar();
		this.render_main();
		this.render_detail();
	}

	render_sidebar() {
		const views = [
			{ key: "my_day", label: __("My Day"), icon: "sun", count: this.my_day_tasks().length },
			{
				key: "important",
				label: __("Important"),
				icon: "star",
				count: this.important_tasks().length,
			},
			{
				key: "planned",
				label: __("Planned"),
				icon: "calendar",
				count: this.planned_base_tasks().length,
			},
			{
				key: "assigned",
				label: __("Assigned to Me"),
				icon: "user",
				count: this.state.assigned_tasks.length,
			},
			{
				key: "completed",
				label: __("Completed"),
				icon: "circleCheck",
				count: this.completed_tasks().length,
			},
		];

		const nav_html = views
			.map((v) => {
				const active = this.state.view === v.key;
				return `<button type="button" class="ptd-nav-item ${
					active ? "is-active" : ""
				}" data-view="${v.key}">
					<span class="ptd-nav-icon">${this.icon(v.icon)}</span>
					<span class="ptd-nav-label">${this.escape_html(v.label)}</span>
					${v.count ? `<span class="ptd-count">${v.count}</span>` : ""}
				</button>`;
			})
			.join("");

		const lists_html = this.state.lists
			.map((list) => {
				const active = this.state.view === `list:${list.name}`;
				return `<div class="ptd-list-item ${
					active ? "is-active" : ""
				}" role="button" tabindex="0" data-list="${this.escape_html(list.name)}">
					<span class="ptd-list-icon">${this.icon("folder")}</span>
					<span class="ptd-list-label">${this.escape_html(list.list_name)}</span>
					${list.count ? `<span class="ptd-count">${list.count}</span>` : ""}
					<span class="ptd-list-actions">
						<button type="button" class="ptd-icon-btn ptd-rename-list" data-list="${this.escape_html(
							list.name
						)}" title="${__("Rename list")}">${this.icon("edit")}</button>
						<button type="button" class="ptd-icon-btn ptd-delete-list" data-list="${this.escape_html(
							list.name
						)}" title="${__("Delete list")}">${this.icon("trash")}</button>
					</span>
				</div>`;
			})
			.join("");

		this.$container.find(".ptd-sidebar").html(`
			<div class="ptd-sidebar-top">
				<span class="ptd-brand">${this.icon("circleCheck")}</span>
				<span class="ptd-brand-text">${__("To Do")}</span>
			</div>
			<nav class="ptd-nav">${nav_html}</nav>
			<div class="ptd-lists">
				<div class="ptd-lists-header">
					<span>${__("My Lists")}</span>
					<button type="button" class="ptd-icon-btn ptd-add-list" title="${__(
						"New list"
					)}">${this.icon("plus")}</button>
				</div>
				<div class="ptd-list-items">
					${
						lists_html ||
						`<div class="ptd-lists-empty">${__("No lists yet")}</div>`
					}
				</div>
			</div>
		`);
	}

	render_main() {
		const meta = this.get_view_meta();
		const is_list = this.state.view.startsWith("list:");

		const header_html = `
			<div class="ptd-header-left">
				<div class="ptd-view-icon ${this.state.view === "my_day" ? "is-sun" : ""}">${this.icon(
					meta.icon
				)}</div>
				<div>
					<h3 class="ptd-view-title">${this.escape_html(meta.title)}</h3>
					<div class="ptd-view-sub">${this.escape_html(meta.subtitle || "")}</div>
				</div>
			</div>
			<div class="ptd-header-actions">
				${
					is_list
						? `<button type="button" class="btn btn-default btn-sm ptd-rename-current">${this.icon(
								"edit"
						  )} ${__("Rename")}</button>
						   <button type="button" class="btn btn-default btn-sm ptd-delete-current">${this.icon(
								"trash"
						   )} ${__("Delete List")}</button>`
						: ""
				}
				${
					this.state.can_add_existing
						? `<button type="button" class="btn btn-default btn-sm ptd-add-existing">${__(
								"Add Existing Task"
						  )}</button>`
						: ""
				}
				<button type="button" class="btn btn-primary btn-sm ptd-add-personal">${this.icon(
					"plus"
				)} ${__("Add Task")}</button>
			</div>`;

		let body_html = "";
		if (this.state.view === "planned") {
			const filters = [
				["today", __("Today")],
				["tomorrow", __("Tomorrow")],
				["upcoming", __("Upcoming")],
			];
			body_html += `<div class="ptd-tabs">${filters
				.map(
					([key, label]) =>
						`<button type="button" class="ptd-tab ${
							this.state.planned_filter === key ? "is-active" : ""
						}" data-filter="${key}">${label}</button>`
				)
				.join("")}</div>`;
		}

		if (this.state.view === "assigned") {
			body_html += this.render_assigned_view();
		} else {
			body_html += this.render_personal_view();
		}

		this.$container.find(".ptd-main").html(`
			<header class="ptd-header">${header_html}</header>
			<div class="ptd-body">${body_html}</div>
		`);
	}

	render_personal_view() {
		const tasks = this.get_view_tasks();
		if (!tasks.length) return this.render_empty(this.state.view);
		return `<div class="ptd-tasks">${tasks.map((t) => this.task_row_html(t)).join("")}</div>`;
	}

	render_assigned_view() {
		const assigned = this.state.assigned_tasks || [];
		if (!assigned.length) return this.render_empty("assigned");
		const rows = assigned
			.map((item) => {
				if (item.todo_name) {
					const todo = this.state.tasks.find((t) => t.name === item.todo_name);
					if (todo) return this.task_row_html(todo);
				}
				return this.assigned_row_html(item);
			})
			.join("");
		return `<div class="ptd-tasks">${rows}</div>`;
	}

	task_row_html(task) {
		const completed = task.status === "Completed";
		const in_progress = task.status === "In Progress";
		const my_day_active = task.my_day && task.my_day_date === this.state.today;
		const badges = [];

		if (task.project || task.project_label) {
			badges.push(
				`<span class="ptd-badge">${this.icon("folder")}<span>${this.escape_html(
					task.project_label || task.project
				)}</span></span>`
			);
		}
		badges.push(
			`<span class="ptd-badge ptd-badge-source">${
				task.source === "Project Task" ? __("Project Task") : __("Personal Task")
			}</span>`
		);
		if (task.list) {
			const list_label = this.get_list_label(task.list);
			if (list_label) {
				badges.push(
					`<span class="ptd-badge">${this.icon("list")}<span>${this.escape_html(
						list_label
					)}</span></span>`
				);
			}
		}
		if (task.due_date) {
			const overdue = !completed && task.due_date < this.state.today;
			badges.push(
				`<span class="ptd-badge ptd-badge-due ${
					overdue ? "is-overdue" : ""
				}">${this.icon("calendar")}<span>${this.escape_html(
					this.format_due(task.due_date)
				)}</span></span>`
			);
		}
		if (task.reminder) {
			badges.push(
				`<span class="ptd-badge">${this.icon("bell")}<span>${this.escape_html(
					this.format_datetime(task.reminder)
				)}</span></span>`
			);
		}
		if (completed && task.completed_on) {
			badges.push(
				`<span class="ptd-badge ptd-badge-completed">${__("Completed")} ${this.escape_html(
					this.format_datetime(task.completed_on)
				)}</span>`
			);
		} else if (in_progress) {
			badges.push(
				`<span class="ptd-badge ptd-badge-progress">${__("In Progress")}</span>`
			);
		}

		const status_options = ["Open", "In Progress", "Completed"]
			.map(
				(status) =>
					`<option value="${status}" ${
						task.status === status ? "selected" : ""
					}>${__(status)}</option>`
			)
			.join("");

		return `<div class="ptd-task ${completed ? "is-completed" : ""} ${
			in_progress ? "is-in-progress" : ""
		}" data-name="${this.escape_html(task.name)}">
			<button type="button" class="ptd-task-check" data-action="toggle-complete" title="${
				completed ? __("Reopen task") : __("Mark completed")
			}" aria-label="${completed ? __("Reopen task") : __("Mark completed")}">${this.icon(
			"check"
		)}</button>
			<div class="ptd-task-main ptd-task-open" data-action="open-detail">
				<div class="ptd-task-title">${this.escape_html(task.title)}</div>
				<div class="ptd-task-meta">${badges.join("")}</div>
			</div>
			<div class="ptd-task-actions">
				<button type="button" class="ptd-icon-btn ptd-task-sun ${
					my_day_active ? "is-active" : ""
				}" data-action="toggle-my-day" title="${
			my_day_active ? __("Remove from My Day") : __("Add to My Day")
		}" aria-label="${my_day_active ? __("Remove from My Day") : __("Add to My Day")}">${this.icon(
			"sun"
		)}</button>
				<button type="button" class="ptd-icon-btn ptd-task-star ${
					task.important ? "is-active" : ""
				}" data-action="toggle-important" title="${
			task.important ? __("Remove from Important") : __("Mark as important")
		}" aria-label="${
			task.important ? __("Remove from Important") : __("Mark as important")
		}">${this.icon("star")}</button>
				<select class="ptd-status-select" data-action="status" title="${__(
					"Status"
				)}" aria-label="${__("Status")}">${status_options}</select>
				<button type="button" class="ptd-icon-btn ptd-task-delete" data-action="delete" title="${__(
					"Delete task"
				)}" aria-label="${__("Delete task")}">${this.icon("trash")}</button>
			</div>
		</div>`;
	}

	assigned_row_html(task) {
		const badges = [];
		if (task.project || task.project_label) {
			badges.push(
				`<span class="ptd-badge">${this.icon("folder")}<span>${this.escape_html(
					task.project_label || task.project
				)}</span></span>`
			);
		}
		badges.push(
			`<span class="ptd-badge ptd-badge-source">${this.escape_html(
				__(task.status || "Open")
			)}</span>`
		);
		if (task.due_date) {
			const overdue = task.due_date < this.state.today;
			badges.push(
				`<span class="ptd-badge ptd-badge-due ${
					overdue ? "is-overdue" : ""
				}">${this.icon("calendar")}<span>${this.escape_html(
					this.format_due(task.due_date)
				)}</span></span>`
			);
		}
		return `<div class="ptd-task ptd-task-assigned" data-task="${this.escape_html(task.name)}">
			<span class="ptd-task-assigned-icon">${this.icon("user")}</span>
			<div class="ptd-task-main">
				<div class="ptd-task-title">${this.escape_html(task.title)}</div>
				<div class="ptd-task-meta">${badges.join("")}</div>
			</div>
			<div class="ptd-task-actions">
				<button type="button" class="btn btn-default btn-xs ptd-task-add-assigned" data-task="${this.escape_html(
					task.name
				)}">${this.icon("plus")} ${__("Add to My Tasks")}</button>
			</div>
		</div>`;
	}

	render_empty(view) {
		let title = __("Nothing here yet");
		let text = "";
		let icon = "circleCheck";
		if (view === "my_day") {
			title = __("Your day is clear");
			text = __("Add tasks to My Day to plan your focus for today.");
			icon = "sun";
		} else if (view === "important") {
			title = __("No important tasks");
			text = __("Star tasks to see them in Important.");
			icon = "star";
		} else if (view === "planned") {
			title = __("No planned tasks");
			text = __("Tasks with due dates appear here.");
			icon = "calendar";
		} else if (view === "assigned") {
			title = __("No assigned project tasks");
			text = __("Project tasks assigned to you will appear here.");
			icon = "user";
		} else if (view === "completed") {
			title = __("No completed tasks");
			text = __("Tasks you finish will appear here.");
			icon = "circleCheck";
		} else if (view.startsWith("list:")) {
			title = __("This list is empty");
			text = __("Assign tasks to this list from the task details panel.");
			icon = "folder";
		}
		return `<div class="ptd-empty">
			<div class="ptd-empty-icon">${this.icon(icon)}</div>
			<div class="ptd-empty-title">${this.escape_html(title)}</div>
			<div class="ptd-empty-text">${this.escape_html(text)}</div>
		</div>`;
	}

	render_detail() {
		const $panel = this.$container.find(".ptd-detail");
		const task = this.state.tasks.find((t) => t.name === this.state.selected_task);
		if (!task) {
			$panel.prop("hidden", true).empty();
			return;
		}
		$panel.prop("hidden", false);

		const list_options = `<option value="">${__("No list")}</option>${this.state.lists
			.map(
				(list) =>
					`<option value="${this.escape_html(list.name)}" ${
						list.name === task.list ? "selected" : ""
					}>${this.escape_html(list.list_name)}</option>`
			)
			.join("")}`;

		const status_options = ["Open", "In Progress", "Completed"]
			.map(
				(status) =>
					`<option value="${status}" ${
						task.status === status ? "selected" : ""
					}>${__(status)}</option>`
			)
			.join("");

		$panel.html(`
			<div class="ptd-detail-head">
				<span class="ptd-detail-title">${__("Task Details")}</span>
				<button type="button" class="ptd-icon-btn ptd-detail-close" title="${__(
					"Close"
				)}" aria-label="${__("Close")}">${this.icon("close")}</button>
			</div>
			<div class="ptd-detail-body">
				<div class="ptd-detail-field">
					<label>${__("Task Title")}</label>
					<input type="text" class="form-control input-sm ptd-detail-input" data-field="title" value="${this.escape_html(
						task.title
					)}">
				</div>
				<div class="ptd-detail-field">
					<label>${__("Description")}</label>
					<textarea class="form-control input-sm ptd-detail-input" data-field="description" rows="4">${this.escape_html(
						task.description
					)}</textarea>
				</div>
				<div class="ptd-detail-field">
					<label>${__("Source")}</label>
					<div class="ptd-detail-readonly">${this.escape_html(task.source)}${
			task.project_task
				? ` &middot; <a href="#" class="ptd-open-task" data-task="${this.escape_html(
						task.project_task
				  )}">${this.escape_html(task.project_task)}</a>`
				: ""
		}</div>
				</div>
				${
					task.project || task.project_label
						? `<div class="ptd-detail-field">
							<label>${__("Project")}</label>
							<div class="ptd-detail-readonly">${this.escape_html(
								task.project_label || task.project
							)}</div>
						</div>`
						: ""
				}
				<div class="ptd-detail-grid">
					<div class="ptd-detail-field">
						<label>${__("Due Date")}</label>
						<input type="date" class="form-control input-sm ptd-detail-input" data-field="due_date" value="${this.escape_html(
							task.due_date || ""
						)}">
					</div>
					<div class="ptd-detail-field">
						<label>${__("Reminder")}</label>
						<input type="datetime-local" class="form-control input-sm ptd-detail-input" data-field="reminder" value="${this.escape_html(
							this.format_reminder_input(task.reminder)
						)}">
					</div>
				</div>
				<div class="ptd-detail-field">
					<label>${__("Status")}</label>
					<select class="form-control input-sm ptd-detail-input" data-field="status">${status_options}</select>
				</div>
				<div class="ptd-detail-field">
					<label>${__("List")}</label>
					<select class="form-control input-sm ptd-detail-input" data-field="list">${list_options}</select>
				</div>
				<div class="ptd-detail-checks">
					<label><input type="checkbox" class="ptd-detail-input" data-field="important" ${
						task.important ? "checked" : ""
					}> ${__("Important")}</label>
					<label><input type="checkbox" class="ptd-detail-input" data-field="my_day" ${
						task.my_day && task.my_day_date === this.state.today ? "checked" : ""
					}> ${__("My Day")}</label>
				</div>
				${
					task.completed_on
						? `<div class="ptd-detail-readonly ptd-detail-completed">${__(
								"Completed on"
						  )}: ${this.escape_html(this.format_datetime(task.completed_on))}</div>`
						: ""
				}
				<div class="ptd-detail-actions">
					<button type="button" class="btn btn-default btn-sm ptd-detail-delete">${this.icon(
						"trash"
					)} ${__("Delete")}</button>
					<button type="button" class="btn btn-primary btn-sm ptd-detail-save">${__(
						"Save"
					)}</button>
				</div>
			</div>
		`);
	}

	select_view(view) {
		this.state.view = view;
		this.state.selected_task = null;
		this.render_all();
	}

	bind_events() {
		this.$container.on("click", ".ptd-nav-item", (e) => {
			const view = $(e.currentTarget).data("view");
			this.select_view(view);
		});

		this.$container.on("click", ".ptd-list-item", (e) => {
			if ($(e.target).closest(".ptd-rename-list, .ptd-delete-list").length) return;
			const name = $(e.currentTarget).data("list");
			this.select_view(`list:${name}`);
		});

		this.$container.on("keydown", ".ptd-list-item", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				if ($(e.target).closest("button").length) return;
				e.preventDefault();
				const name = $(e.currentTarget).data("list");
				this.select_view(`list:${name}`);
			}
		});

		this.$container.on("click", ".ptd-add-list", () => this.create_list());
		this.$container.on("click", ".ptd-rename-list", (e) => {
			e.stopPropagation();
			this.rename_list($(e.currentTarget).data("list"));
		});
		this.$container.on("click", ".ptd-delete-list", (e) => {
			e.stopPropagation();
			this.delete_list($(e.currentTarget).data("list"));
		});
		this.$container.on("click", ".ptd-rename-current", () => {
			const name = this.current_list_name();
			if (name) this.rename_list(name);
		});
		this.$container.on("click", ".ptd-delete-current", () => {
			const name = this.current_list_name();
			if (name) this.delete_list(name);
		});

		this.$container.on("click", ".ptd-add-personal", () => this.open_add_personal());
		this.$container.on("click", ".ptd-add-existing", () => this.open_add_existing());
		this.$container.on("click", ".ptd-tab", (e) => {
			this.state.planned_filter = $(e.currentTarget).data("filter");
			this.render_main();
		});

		this.$container.on("click", ".ptd-task-check", (e) => {
			const $row = $(e.currentTarget).closest(".ptd-task");
			const name = $row.data("name");
			if (name) this.toggle_complete(name);
		});
		this.$container.on("click", ".ptd-task-open", (e) => {
			const name = $(e.currentTarget).closest(".ptd-task").data("name");
			if (!name) return;
			this.state.selected_task = name;
			this.render_detail();
		});
		this.$container.on("click", ".ptd-task-sun", (e) => {
			const name = $(e.currentTarget).closest(".ptd-task").data("name");
			const task = this.state.tasks.find((t) => t.name === name);
			if (task) this.set_my_day(task);
		});
		this.$container.on("click", ".ptd-task-star", (e) => {
			const name = $(e.currentTarget).closest(".ptd-task").data("name");
			const task = this.state.tasks.find((t) => t.name === name);
			if (task) this.toggle_important(task);
		});
		this.$container.on("change", ".ptd-status-select", (e) => {
			const name = $(e.currentTarget).closest(".ptd-task").data("name");
			const status = $(e.currentTarget).val();
			if (name) this.set_status(name, status);
		});
		this.$container.on("click", ".ptd-task-delete", (e) => {
			const name = $(e.currentTarget).closest(".ptd-task").data("name");
			if (name) this.delete_task(name);
		});
		this.$container.on("click", ".ptd-task-add-assigned", (e) => {
			const name = $(e.currentTarget).data("task");
			if (name) this.add_single_existing(name, $(e.currentTarget));
		});

		this.$container.on("click", ".ptd-detail-close", () => {
			this.state.selected_task = null;
			this.render_detail();
		});
		this.$container.on("click", ".ptd-detail-save", () => this.save_detail());
		this.$container.on("click", ".ptd-detail-delete", () => {
			if (this.state.selected_task) this.delete_task(this.state.selected_task);
		});
		this.$container.on("click", ".ptd-open-task", (e) => {
			e.preventDefault();
			const name = $(e.currentTarget).data("task");
			if (name) frappe.set_route("Form", "Task", name);
		});
	}

	toggle_complete(name) {
		const task = this.state.tasks.find((t) => t.name === name);
		if (!task) return;
		const status = task.status === "Completed" ? "Open" : "Completed";
		this.set_status(name, status);
	}

	set_status(name, status) {
		this.api("set_status", { name: name, status: status })
			.then(() => this.load_data({ silent: true }))
			.catch((err) => {
				this.show_error(err);
				this.render_all();
			});
	}

	set_my_day(task) {
		const active = task.my_day && task.my_day_date === this.state.today;
		this.api("set_my_day", { name: task.name, value: active ? 0 : 1 })
			.then(() => this.load_data({ silent: true }))
			.catch((err) => this.show_error(err));
	}

	toggle_important(task) {
		this.api("toggle_important", { name: task.name, important: task.important ? 0 : 1 })
			.then(() => this.load_data({ silent: true }))
			.catch((err) => this.show_error(err));
	}

	delete_task(name) {
		const task = this.state.tasks.find((t) => t.name === name);
		const title = task ? task.title : name;
		frappe.confirm(
			__("Delete task {0}? This does not delete the linked project task.", [
				`<b>${this.escape_html(title)}</b>`,
			]),
			() => {
				this.api("delete_todo", { name: name })
					.then(() => {
						if (this.state.selected_task === name) this.state.selected_task = null;
						frappe.show_alert({ message: __("Task deleted"), indicator: "green" });
						return this.load_data({ silent: true });
					})
					.catch((err) => this.show_error(err));
			}
		);
	}

	save_detail() {
		const task = this.state.tasks.find((t) => t.name === this.state.selected_task);
		if (!task) return;
		const $panel = this.$container.find(".ptd-detail");
		const payload = {};
		$panel.find(".ptd-detail-input").each((i, el) => {
			const $el = $(el);
			const field = $el.data("field");
			if (!field) return;
			if ($el.attr("type") === "checkbox") {
				payload[field] = $el.is(":checked") ? 1 : 0;
			} else {
				payload[field] = $el.val() || "";
			}
		});

		const $save = $panel.find(".ptd-detail-save");
		$save.prop("disabled", true).text(__("Saving..."));
		this.api("update_task", { name: task.name, data: JSON.stringify(payload) })
			.then(() => {
				frappe.show_alert({ message: __("Saved"), indicator: "green" });
				return this.load_data({ silent: true });
			})
			.catch((err) => {
				this.show_error(err);
				$save.prop("disabled", false).text(__("Save"));
			});
	}

	create_list() {
		frappe.prompt(
			[
				{
					fieldname: "list_name",
					fieldtype: "Data",
					label: __("List Name"),
					reqd: 1,
				},
			],
			(values) => {
				const name = (values.list_name || "").trim();
				if (!name) return;
				this.api("create_list", { list_name: name })
					.then(() => {
						frappe.show_alert({ message: __("List created"), indicator: "green" });
						return this.load_data({ silent: true });
					})
					.catch((err) => this.show_error(err));
			},
			__("New List"),
			__("Create")
		);
	}

	rename_list(name) {
		const list = this.state.lists.find((l) => l.name === name);
		if (!list) return;
		frappe.prompt(
			[
				{
					fieldname: "list_name",
					fieldtype: "Data",
					label: __("List Name"),
					default: list.list_name,
					reqd: 1,
				},
			],
			(values) => {
				const new_name = (values.list_name || "").trim();
				if (!new_name || new_name === list.list_name) return;
				this.api("rename_list", { name: name, list_name: new_name })
					.then(() => {
						frappe.show_alert({ message: __("List renamed"), indicator: "green" });
						return this.load_data({ silent: true });
					})
					.catch((err) => this.show_error(err));
			},
			__("Rename List"),
			__("Save")
		);
	}

	delete_list(name) {
		const list = this.state.lists.find((l) => l.name === name);
		if (!list) return;
		frappe.confirm(
			__("Delete list {0}? Tasks in this list will not be deleted.", [
				`<b>${this.escape_html(list.list_name)}</b>`,
			]),
			() => {
				this.api("delete_list", { name: name })
					.then(() => {
						if (this.state.view === `list:${name}`) this.state.view = "my_day";
						frappe.show_alert({ message: __("List deleted"), indicator: "green" });
						return this.load_data({ silent: true });
					})
					.catch((err) => this.show_error(err));
			}
		);
	}

	add_single_existing(name, $btn) {
		$btn.prop("disabled", true);
		this.api("add_existing_tasks", { tasks: JSON.stringify([name]) })
			.then((res) => {
				const created = res && res.created ? res.created.length : 0;
				const skipped = res && res.skipped ? res.skipped.length : 0;
				if (created) {
					frappe.show_alert({ message: __("Added to your To Do"), indicator: "green" });
				} else if (skipped) {
					frappe.show_alert({
						message: __("This task is already in your To Do"),
						indicator: "orange",
					});
				}
				return this.load_data({ silent: true });
			})
			.catch((err) => {
				this.show_error(err);
				$btn.prop("disabled", false);
			});
	}

	open_modal(title, content) {
		this.close_modal();
		const $modal = $(`
			<div class="ptd-modal-overlay">
				<div class="ptd-modal" role="dialog" aria-modal="true" aria-label="${this.escape_html(
					title
				)}">
					<div class="ptd-modal-head">
						<h4>${this.escape_html(title)}</h4>
						<button type="button" class="ptd-icon-btn ptd-modal-close" title="${__(
							"Close"
						)}" aria-label="${__("Close")}">${this.icon("close")}</button>
					</div>
					<div class="ptd-modal-body">${content}</div>
				</div>
			</div>
		`).appendTo(document.body);
		this.$modal = $modal;
		$modal.on("click", (e) => {
			if (e.target === $modal[0]) this.close_modal();
		});
		$modal.on("click", ".ptd-modal-close", () => this.close_modal());
		$(document).on("keydown.ptdmodal", (e) => {
			if (e.key === "Escape") this.close_modal();
		});
		return $modal;
	}

	close_modal() {
		if (this.$modal) {
			this.$modal.remove();
			this.$modal = null;
		}
		$(document).off("keydown.ptdmodal");
	}

	open_add_personal() {
		const default_list = this.current_list_name() || "";
		const list_options = [`<option value="">${__("No list")}</option>`]
			.concat(
				this.state.lists.map(
					(list) =>
						`<option value="${this.escape_html(list.name)}" ${
							list.name === default_list ? "selected" : ""
						}>${this.escape_html(list.list_name)}</option>`
				)
			)
			.join("");

		const $modal = this.open_modal(
			__("Add Personal Task"),
			`
			<form class="ptd-form ptd-personal-form">
				<div class="ptd-form-group">
					<label>${__("Task Title")} <span class="ptd-req">*</span></label>
					<input type="text" class="form-control input-sm ptd-input" name="title" autocomplete="off" required>
				</div>
				<div class="ptd-form-group">
					<label>${__("Description")}</label>
					<textarea class="form-control input-sm ptd-input" name="description" rows="3"></textarea>
				</div>
				<div class="ptd-form-row">
					<div class="ptd-form-group">
						<label>${__("Due Date")}</label>
						<input type="date" class="form-control input-sm ptd-input" name="due_date">
					</div>
					<div class="ptd-form-group">
						<label>${__("Reminder")}</label>
						<input type="datetime-local" class="form-control input-sm ptd-input" name="reminder">
					</div>
				</div>
				<div class="ptd-form-group">
					<label>${__("List")}</label>
					<select class="form-control input-sm ptd-input" name="list_name">${list_options}</select>
				</div>
				<div class="ptd-form-checks">
					<label><input type="checkbox" name="important"> ${__("Important")}</label>
					<label><input type="checkbox" name="my_day" ${
						this.state.view === "my_day" ? "checked" : ""
					}> ${__("Add to My Day")}</label>
				</div>
				<div class="ptd-modal-actions">
					<button type="button" class="btn btn-default ptd-cancel">${__("Cancel")}</button>
					<button type="submit" class="btn btn-primary ptd-submit">${__("Add Task")}</button>
				</div>
			</form>
		`
		);
		$modal.find(".ptd-cancel").on("click", () => this.close_modal());
		$modal.find("form").on("submit", (e) => {
			e.preventDefault();
			this.submit_personal_task($modal);
		});
		$modal.find('input[name="title"]').trigger("focus");
	}

	submit_personal_task($modal) {
		const $form = $modal.find("form");
		const get = (name) => $form.find(`[name="${name}"]`);
		const title = (get("title").val() || "").trim();
		if (!title) {
			frappe.show_alert({ message: __("Task Title is required."), indicator: "orange" });
			get("title").trigger("focus");
			return;
		}

		const payload = {
			title: title,
			description: (get("description").val() || "").trim(),
			due_date: get("due_date").val() || "",
			reminder: get("reminder").val() || "",
			important: get("important").is(":checked") ? 1 : 0,
			my_day: get("my_day").is(":checked") ? 1 : 0,
			list_name: get("list_name").val() || "",
		};

		const $submit = $modal.find(".ptd-submit");
		$submit.prop("disabled", true).text(__("Adding..."));
		this.api("create_personal_task", payload)
			.then(() => {
				this.close_modal();
				frappe.show_alert({ message: __("Task added"), indicator: "green" });
				return this.load_data({ silent: true });
			})
			.catch((err) => {
				this.show_error(err);
				$submit.prop("disabled", false).text(__("Add Task"));
			});
	}

	open_add_existing() {
		this._existing_selected = new Set();
		this._existing_filters = { search: "", project: "", assigned_to: "" };
		const $modal = this.open_modal(
			__("Add Existing Task"),
			`
			<div class="ptd-existing">
				<div class="ptd-existing-filters">
					<input type="text" class="form-control input-sm ptd-existing-search" placeholder="${__(
						"Search by task name..."
					)}" autocomplete="off">
					<select class="form-control input-sm ptd-existing-project">
						<option value="">${__("All Projects")}</option>
					</select>
					<select class="form-control input-sm ptd-existing-assignee">
						<option value="">${__("All Assigned Users")}</option>
					</select>
				</div>
				<div class="ptd-existing-list">
					<div class="ptd-loading">${__("Loading...")}</div>
				</div>
				<div class="ptd-modal-actions">
					<span class="ptd-existing-count">${__("0 selected")}</span>
					<button type="button" class="btn btn-default ptd-cancel">${__("Cancel")}</button>
					<button type="button" class="btn btn-primary ptd-existing-add" disabled>${__(
						"Add to My Tasks"
					)}</button>
				</div>
			</div>
		`
		);

		let search_timer = null;
		$modal.on("input", ".ptd-existing-search", (e) => {
			this._existing_filters.search = $(e.currentTarget).val() || "";
			this._existing_selected.clear();
			clearTimeout(search_timer);
			search_timer = setTimeout(() => this.load_existing_tasks(false), 300);
		});
		$modal.on("change", ".ptd-existing-project", (e) => {
			this._existing_filters.project = $(e.currentTarget).val() || "";
			this._existing_selected.clear();
			this.load_existing_tasks(false);
		});
		$modal.on("change", ".ptd-existing-assignee", (e) => {
			this._existing_filters.assigned_to = $(e.currentTarget).val() || "";
			this._existing_selected.clear();
			this.load_existing_tasks(false);
		});
		$modal.on("change", ".ptd-existing-check", (e) => {
			const name = $(e.currentTarget).val();
			if ($(e.currentTarget).is(":checked")) {
				this._existing_selected.add(name);
			} else {
				this._existing_selected.delete(name);
			}
			this.update_existing_selection();
		});
		$modal.on("click", ".ptd-cancel", () => this.close_modal());
		$modal.on("click", ".ptd-existing-add", () => this.submit_existing_tasks());

		this.load_existing_tasks(true);
	}

	load_existing_tasks(populate_filters) {
		if (!this.$modal) return;
		const seq = ++this._existing_seq;
		const args = {
			search: this._existing_filters.search || "",
			project: this._existing_filters.project || "",
			assigned_to: this._existing_filters.assigned_to || "",
		};
		this.api("get_available_tasks", args)
			.then((res) => {
				if (seq !== this._existing_seq || !this.$modal) return;
				const tasks = (res && res.tasks) || [];
				if (populate_filters) {
					const projects = (res && res.projects) || this.state.projects || [];
					const project_select = this.$modal.find(".ptd-existing-project");
					project_select.html(
						`<option value="">${__("All Projects")}</option>` +
							projects
								.map(
									(p) =>
										`<option value="${this.escape_html(p.name)}">${this.escape_html(
											p.label || p.name
										)}</option>`
								)
								.join("")
					);
					project_select.val(this._existing_filters.project || "");

					const assignees = (res && res.assignees) || [];
					const assignee_select = this.$modal.find(".ptd-existing-assignee");
					assignee_select.html(
						`<option value="">${__("All Assigned Users")}</option>` +
							assignees
								.map(
									(a) =>
										`<option value="${this.escape_html(a.name)}">${this.escape_html(
											a.label || a.name
										)}</option>`
								)
								.join("")
					);
					assignee_select.val(this._existing_filters.assigned_to || "");
				}
				this.render_existing_results(tasks);
			})
			.catch((err) => {
				if (seq !== this._existing_seq || !this.$modal) return;
				this.$modal
					.find(".ptd-existing-list")
					.html(
						`<div class="ptd-error">${this.escape_html(this.get_error_message(err))}</div>`
					);
			});
	}

	render_existing_results(tasks) {
		if (!this.$modal) return;
		const $list = this.$modal.find(".ptd-existing-list");
		if (!tasks.length) {
			$list.html(`<div class="ptd-empty-small">${__("No tasks found.")}</div>`);
			this.update_existing_selection();
			return;
		}
		$list.html(
			tasks
				.map((task) => {
					const added = !!task.todo_name;
					const checked = this._existing_selected.has(task.name) ? "checked" : "";
					const meta = [];
					if (task.project_label) {
						meta.push(
							`<span class="ptd-badge">${this.escape_html(task.project_label)}</span>`
						);
					}
					meta.push(
						`<span class="ptd-badge ptd-badge-source">${this.escape_html(
							__(task.status || "Open")
						)}</span>`
					);
					if (task.due_date) {
						meta.push(
							`<span class="ptd-badge ptd-badge-due">${this.escape_html(
								this.format_due(task.due_date)
							)}</span>`
						);
					}
					if (task.assigned_labels && task.assigned_labels.length) {
						meta.push(
							`<span class="ptd-badge">${this.escape_html(
								task.assigned_labels.join(", ")
							)}</span>`
						);
					}
					return `<label class="ptd-existing-row ${added ? "is-added" : ""}">
						<input type="checkbox" class="ptd-existing-check" value="${this.escape_html(
							task.name
						)}" ${added ? "disabled" : ""} ${checked}>
						<div class="ptd-existing-main">
							<div class="ptd-existing-title">${this.escape_html(task.title)}</div>
							<div class="ptd-existing-meta">${meta.join("")}</div>
						</div>
						${
							added
								? `<span class="ptd-badge ptd-badge-added">${__("Added")}</span>`
								: ""
						}
					</label>`;
				})
				.join("")
		);
		this.update_existing_selection();
	}

	update_existing_selection() {
		if (!this.$modal) return;
		const count = this._existing_selected.size;
		this.$modal
			.find(".ptd-existing-count")
			.text(count ? __("{0} selected", [count]) : __("0 selected"));
		this.$modal.find(".ptd-existing-add").prop("disabled", count === 0);
	}

	submit_existing_tasks() {
		const names = Array.from(this._existing_selected);
		if (!names.length || !this.$modal) return;
		const $add = this.$modal.find(".ptd-existing-add");
		$add.prop("disabled", true).text(__("Adding..."));
		this.api("add_existing_tasks", { tasks: JSON.stringify(names) })
			.then((res) => {
				this.close_modal();
				const created = res && res.created ? res.created.length : 0;
				const skipped = res && res.skipped ? res.skipped.length : 0;
				let msg = __("Added {0} task(s) to your To Do.", [created]);
				if (skipped) {
					msg += " " + __("{0} task(s) were already in your To Do.", [skipped]);
				}
				frappe.show_alert({ message: msg, indicator: "green" });
				return this.load_data({ silent: true });
			})
			.catch((err) => {
				this.show_error(err);
				$add.prop("disabled", false).text(__("Add to My Tasks"));
			});
	}

	inject_styles() {
		if ($("#personal-to-do-style").length) return;
		$(
			`<style id="personal-to-do-style">
			.ptd-page {
				color: var(--text-color);
				font-size: 13px;
			}
			.ptd-shell {
				display: flex;
				align-items: stretch;
				min-height: calc(100vh - 220px);
				height: calc(100vh - 220px);
				border: 1px solid var(--border-color);
				border-radius: var(--border-radius-md);
				background: var(--card-bg);
				overflow: hidden;
			}
			.ptd-sidebar {
				width: 235px;
				flex: 0 0 235px;
				display: flex;
				flex-direction: column;
				background: var(--subtle-fg);
				border-right: 1px solid var(--border-color);
				padding: 14px 10px;
				overflow-y: auto;
			}
			.ptd-sidebar-top {
				display: flex;
				align-items: center;
				gap: 8px;
				padding: 0 8px 14px;
				color: var(--primary);
				font-weight: 600;
				font-size: 15px;
			}
			.ptd-brand {
				display: inline-flex;
			}
			.ptd-brand .ptd-svg { width: 22px; height: 22px; }
			.ptd-nav {
				display: flex;
				flex-direction: column;
				gap: 2px;
			}
			.ptd-nav-item, .ptd-list-item {
				display: flex;
				align-items: center;
				gap: 9px;
				width: 100%;
				border: none;
				background: transparent;
				color: var(--text-color);
				text-align: left;
				padding: 7px 9px;
				border-radius: var(--border-radius-sm, 6px);
				cursor: pointer;
				font-size: 13px;
				line-height: 1.3;
				transition: background 0.12s ease;
			}
			.ptd-nav-item:hover, .ptd-list-item:hover {
				background: var(--control-bg, rgba(0, 0, 0, 0.05));
			}
			.ptd-nav-item.is-active, .ptd-list-item.is-active {
				background: var(--card-bg);
				color: var(--primary);
				font-weight: 600;
				box-shadow: inset 3px 0 0 var(--primary);
			}
			.ptd-nav-icon, .ptd-list-icon {
				display: inline-flex;
				color: var(--text-muted);
			}
			.ptd-nav-item.is-active .ptd-nav-icon, .ptd-list-item.is-active .ptd-list-icon {
				color: var(--primary);
			}
			.ptd-nav-label, .ptd-list-label {
				flex: 1;
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}
			.ptd-count {
				font-size: 11px;
				color: var(--text-muted);
				font-weight: 600;
				background: var(--card-bg);
				border-radius: 10px;
				padding: 1px 7px;
				min-width: 20px;
				text-align: center;
			}
			.ptd-lists {
				margin-top: 18px;
				padding-top: 12px;
				border-top: 1px solid var(--border-color);
			}
			.ptd-lists-header {
				display: flex;
				align-items: center;
				justify-content: space-between;
				padding: 0 6px 6px 9px;
				font-size: 11px;
				font-weight: 600;
				text-transform: uppercase;
				letter-spacing: 0.04em;
				color: var(--text-muted);
			}
			.ptd-list-items {
				display: flex;
				flex-direction: column;
				gap: 2px;
			}
			.ptd-lists-empty {
				padding: 6px 9px;
				color: var(--text-muted);
				font-size: 12px;
			}
			.ptd-list-item {
				position: relative;
			}
			.ptd-list-actions {
				display: none;
				align-items: center;
				gap: 2px;
			}
			.ptd-list-item:hover .ptd-list-actions,
			.ptd-list-item.is-active .ptd-list-actions {
				display: inline-flex;
			}
			.ptd-list-item:hover .ptd-count,
			.ptd-list-item.is-active .ptd-count {
				display: none;
			}
			.ptd-icon-btn {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 26px;
				height: 26px;
				padding: 0;
				border: none;
				border-radius: 6px;
				background: transparent;
				color: var(--text-muted);
				cursor: pointer;
				transition: background 0.12s ease, color 0.12s ease;
			}
			.ptd-icon-btn:hover {
				background: var(--control-bg, rgba(0, 0, 0, 0.07));
				color: var(--text-color);
			}
			.ptd-svg {
				width: 16px;
				height: 16px;
				display: inline-block;
				vertical-align: middle;
				flex-shrink: 0;
			}
			.ptd-main {
				flex: 1;
				min-width: 0;
				display: flex;
				flex-direction: column;
				background: var(--card-bg);
			}
			.ptd-header {
				display: flex;
				align-items: center;
				justify-content: space-between;
				gap: 12px;
				flex-wrap: wrap;
				padding: 14px 18px;
				border-bottom: 1px solid var(--border-color);
			}
			.ptd-header-left {
				display: flex;
				align-items: center;
				gap: 12px;
				min-width: 0;
			}
			.ptd-view-icon {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 34px;
				height: 34px;
				border-radius: 10px;
				background: var(--subtle-fg);
				color: var(--primary);
			}
			.ptd-view-icon.is-sun {
				background: rgba(245, 158, 11, 0.13);
				color: #d97706;
			}
			.ptd-view-icon .ptd-svg { width: 19px; height: 19px; }
			.ptd-view-title {
				margin: 0;
				font-size: 17px;
				font-weight: 600;
				line-height: 1.25;
			}
			.ptd-view-sub {
				font-size: 12px;
				color: var(--text-muted);
				margin-top: 1px;
			}
			.ptd-header-actions {
				display: flex;
				align-items: center;
				gap: 6px;
				flex-wrap: wrap;
			}
			.ptd-header-actions .btn {
				display: inline-flex;
				align-items: center;
				gap: 5px;
			}
			.ptd-tabs {
				display: flex;
				gap: 4px;
				padding: 10px 18px 0;
				border-bottom: 1px solid var(--border-color);
			}
			.ptd-tab {
				border: none;
				background: transparent;
				padding: 6px 12px;
				border-radius: 6px 6px 0 0;
				color: var(--text-muted);
				font-size: 12px;
				font-weight: 500;
				cursor: pointer;
				border-bottom: 2px solid transparent;
			}
			.ptd-tab:hover { color: var(--text-color); }
			.ptd-tab.is-active {
				color: var(--primary);
				border-bottom-color: var(--primary);
				font-weight: 600;
			}
			.ptd-body {
				flex: 1;
				overflow-y: auto;
				min-height: 0;
			}
			.ptd-tasks {
				display: flex;
				flex-direction: column;
			}
			.ptd-task {
				display: flex;
				align-items: center;
				gap: 10px;
				padding: 10px 18px;
				border-bottom: 1px solid var(--border-color);
				transition: background 0.1s ease;
			}
			.ptd-task:hover {
				background: var(--subtle-fg);
			}
			.ptd-task-check {
				width: 21px;
				height: 21px;
				border-radius: 50%;
				border: 2px solid var(--text-muted);
				background: transparent;
				color: transparent;
				display: inline-flex;
				align-items: center;
				justify-content: center;
				padding: 0;
				flex: 0 0 21px;
				cursor: pointer;
				transition: all 0.12s ease;
			}
			.ptd-task-check .ptd-svg { width: 12px; height: 12px; stroke-width: 3; }
			.ptd-task-check:hover {
				border-color: var(--primary);
				color: var(--primary);
			}
			.ptd-task.is-in-progress .ptd-task-check {
				border-color: var(--primary);
				box-shadow: inset 0 0 0 3px var(--card-bg);
				background: var(--primary);
			}
			.ptd-task.is-completed .ptd-task-check {
				background: var(--primary);
				border-color: var(--primary);
				color: #fff;
			}
			.ptd-task-main {
				flex: 1;
				min-width: 0;
			}
			.ptd-task-open { cursor: pointer; }
			.ptd-task-title {
				font-size: 13px;
				font-weight: 500;
				line-height: 1.35;
				word-break: break-word;
			}
			.ptd-task.is-completed .ptd-task-title {
				text-decoration: line-through;
				color: var(--text-muted);
			}
			.ptd-task-meta {
				display: flex;
				flex-wrap: wrap;
				align-items: center;
				gap: 5px;
				margin-top: 4px;
			}
			.ptd-badge {
				display: inline-flex;
				align-items: center;
				gap: 3px;
				font-size: 10.5px;
				line-height: 1.4;
				padding: 1px 6px;
				border-radius: 5px;
				background: var(--subtle-fg);
				color: var(--text-muted);
				white-space: nowrap;
				max-width: 220px;
				overflow: hidden;
				text-overflow: ellipsis;
			}
			.ptd-badge .ptd-svg { width: 11px; height: 11px; }
			.ptd-badge-source {
				background: rgba(99, 102, 241, 0.1);
				color: #6366f1;
			}
			.ptd-badge-due { color: var(--text-muted); }
			.ptd-badge-due.is-overdue {
				background: rgba(239, 68, 68, 0.11);
				color: #dc2626;
				font-weight: 600;
			}
			.ptd-badge-progress {
				background: rgba(59, 130, 246, 0.12);
				color: #2563eb;
			}
			.ptd-badge-completed {
				background: rgba(34, 197, 94, 0.12);
				color: #16a34a;
			}
			.ptd-badge-added {
				background: rgba(34, 197, 94, 0.12);
				color: #16a34a;
			}
			.ptd-task-actions {
				display: flex;
				align-items: center;
				gap: 2px;
				flex-shrink: 0;
			}
			.ptd-task-sun.is-active { color: #d97706; }
			.ptd-task-sun.is-active svg,
			.ptd-task-star.is-active svg { fill: currentColor; }
			.ptd-task-star.is-active { color: #f59e0b; }
			.ptd-status-select {
				max-width: 104px;
				font-size: 11px;
				padding: 2px 18px 2px 6px;
				height: 24px;
				border: 1px solid var(--border-color);
				border-radius: 5px;
				background-color: var(--card-bg);
				color: var(--text-color);
				cursor: pointer;
			}
			.ptd-task-assigned-icon {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 21px;
				height: 21px;
				border-radius: 50%;
				background: var(--subtle-fg);
				color: var(--text-muted);
				flex: 0 0 21px;
			}
			.ptd-task-add-assigned {
				display: inline-flex;
				align-items: center;
				gap: 4px;
				white-space: nowrap;
			}
			.ptd-empty {
				display: flex;
				flex-direction: column;
				align-items: center;
				justify-content: center;
				text-align: center;
				padding: 56px 24px;
				color: var(--text-muted);
			}
			.ptd-empty-icon {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 52px;
				height: 52px;
				border-radius: 50%;
				background: var(--subtle-fg);
				margin-bottom: 12px;
				color: var(--primary);
			}
			.ptd-empty-icon .ptd-svg { width: 24px; height: 24px; }
			.ptd-empty-title {
				font-size: 14px;
				font-weight: 600;
				color: var(--text-color);
				margin-bottom: 4px;
			}
			.ptd-empty-text {
				font-size: 12px;
				max-width: 320px;
			}
			.ptd-loading, .ptd-error {
				padding: 36px 20px;
				text-align: center;
				color: var(--text-muted);
			}
			.ptd-error { color: var(--red-600, #dc2626); }
			.ptd-detail {
				width: 330px;
				flex: 0 0 330px;
				border-left: 1px solid var(--border-color);
				background: var(--card-bg);
				display: flex;
				flex-direction: column;
				overflow-y: auto;
			}
			.ptd-detail[hidden] { display: none !important; }
			.ptd-detail-head {
				display: flex;
				align-items: center;
				justify-content: space-between;
				padding: 12px 14px;
				border-bottom: 1px solid var(--border-color);
			}
			.ptd-detail-title {
				font-weight: 600;
				font-size: 13px;
			}
			.ptd-detail-body {
				padding: 14px;
				display: flex;
				flex-direction: column;
				gap: 11px;
			}
			.ptd-detail-field {
				display: flex;
				flex-direction: column;
				gap: 4px;
			}
			.ptd-detail-field label,
			.ptd-form-group label {
				font-size: 11px;
				font-weight: 600;
				color: var(--text-muted);
				margin: 0;
				text-transform: uppercase;
				letter-spacing: 0.02em;
			}
			.ptd-detail-readonly {
				font-size: 12px;
				color: var(--text-color);
				line-height: 1.5;
				word-break: break-word;
			}
			.ptd-detail-grid {
				display: grid;
				grid-template-columns: 1fr 1fr;
				gap: 9px;
			}
			.ptd-detail-checks, .ptd-form-checks {
				display: flex;
				flex-wrap: wrap;
				gap: 14px;
				font-size: 12px;
			}
			.ptd-detail-checks label, .ptd-form-checks label {
				display: inline-flex;
				align-items: center;
				gap: 5px;
				cursor: pointer;
				text-transform: none;
				font-size: 12px;
				font-weight: 500;
				color: var(--text-color);
			}
			.ptd-detail-completed {
				font-size: 11px;
				color: var(--text-muted);
			}
			.ptd-detail-actions {
				display: flex;
				justify-content: space-between;
				gap: 8px;
				margin-top: 4px;
			}
			.ptd-detail-actions .btn, .ptd-modal-actions .btn {
				display: inline-flex;
				align-items: center;
				gap: 5px;
			}
			.ptd-modal-overlay {
				position: fixed;
				inset: 0;
				background: rgba(15, 23, 42, 0.45);
				z-index: 1050;
				display: flex;
				align-items: center;
				justify-content: center;
				padding: 20px;
			}
			.ptd-modal {
				background: var(--card-bg);
				color: var(--text-color);
				border-radius: var(--border-radius-lg, 10px);
				box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
				width: 100%;
				max-width: 640px;
				max-height: 86vh;
				display: flex;
				flex-direction: column;
				overflow: hidden;
				font-size: 13px;
			}
			.ptd-modal-head {
				display: flex;
				align-items: center;
				justify-content: space-between;
				padding: 13px 16px;
				border-bottom: 1px solid var(--border-color);
			}
			.ptd-modal-head h4 {
				margin: 0;
				font-size: 15px;
				font-weight: 600;
			}
			.ptd-modal-body {
				padding: 16px;
				overflow-y: auto;
			}
			.ptd-form {
				display: flex;
				flex-direction: column;
				gap: 12px;
			}
			.ptd-form-group {
				display: flex;
				flex-direction: column;
				gap: 4px;
			}
			.ptd-form-row {
				display: grid;
				grid-template-columns: 1fr 1fr;
				gap: 12px;
			}
			.ptd-req { color: var(--red-600, #dc2626); }
			.ptd-modal-actions {
				display: flex;
				align-items: center;
				justify-content: flex-end;
				gap: 8px;
				margin-top: 6px;
			}
			.ptd-existing {
				display: flex;
				flex-direction: column;
				gap: 12px;
			}
			.ptd-existing-filters {
				display: grid;
				grid-template-columns: 1.4fr 1fr 1fr;
				gap: 8px;
			}
			.ptd-existing-list {
				border: 1px solid var(--border-color);
				border-radius: 8px;
				max-height: 360px;
				overflow-y: auto;
			}
			.ptd-existing-row {
				display: flex;
				align-items: center;
				gap: 10px;
				padding: 9px 11px;
				border-bottom: 1px solid var(--border-color);
				cursor: pointer;
				margin: 0;
				font-weight: 400;
			}
			.ptd-existing-row:last-child { border-bottom: none; }
			.ptd-existing-row:hover { background: var(--subtle-fg); }
			.ptd-existing-row.is-added { cursor: default; opacity: 0.7; }
			.ptd-existing-main { flex: 1; min-width: 0; }
			.ptd-existing-title {
				font-weight: 500;
				font-size: 13px;
				word-break: break-word;
			}
			.ptd-existing-meta {
				display: flex;
				flex-wrap: wrap;
				gap: 4px;
				margin-top: 4px;
			}
			.ptd-empty-small {
				padding: 26px 12px;
				text-align: center;
				color: var(--text-muted);
			}
			.ptd-existing-count {
				margin-right: auto;
				color: var(--text-muted);
				font-size: 12px;
			}
			@media (max-width: 1000px) {
				.ptd-shell { flex-direction: column; height: auto; }
				.ptd-sidebar { width: 100%; flex: 0 0 auto; border-right: none; border-bottom: 1px solid var(--border-color); }
				.ptd-nav { flex-direction: row; flex-wrap: wrap; }
				.ptd-nav-item { width: auto; }
				.ptd-lists { margin-top: 10px; }
				.ptd-detail { width: 100%; flex: 0 0 auto; border-left: none; border-top: 1px solid var(--border-color); }
				.ptd-existing-filters { grid-template-columns: 1fr; }
				.ptd-form-row { grid-template-columns: 1fr; }
			}
			</style>`
		).appendTo(document.head);
	}
}
