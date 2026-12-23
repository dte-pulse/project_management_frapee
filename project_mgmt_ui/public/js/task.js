frappe.ui.form.on("Task", {
	refresh(frm) {
		load_bucket_options(frm);
		if (
			frm.doc.recurrence &&
			frm.doc.repeat &&
			frm.doc.repeat !== "Does not repeat"
		) {
			frm.add_custom_button(__("Open Recurrence"), function () {
				frappe.set_route("Form", "Task Recurrence", frm.doc.recurrence);
			});
		}
	},

	project(frm) {
		set_bucket_select(frm, "No bucket");
		frm.set_value("bucket", "");
		load_bucket_options(frm);
	},

	bucket_select(frm) {
		if (frm._setting_bucket_select) return;

		const value = frm.doc.bucket_select || "No bucket";
		if (value === "+ New bucket...") {
			create_new_bucket(frm);
			return;
		}

		const bucket_id =
			value === "No bucket" ? "" : (frm._bucket_name_to_id || {})[value] || "";
		frm.set_value("bucket", bucket_id);
	},

	after_save(frm) {
		if (
			frm.doc.repeat &&
			frm.doc.repeat !== "Does not repeat" &&
			!frm.doc.recurrence
		) {
			frm.reload_doc();
		}
	},
});

function set_bucket_select(frm, value) {
	frm._setting_bucket_select = true;
	frm.set_value("bucket_select", value);
	setTimeout(() => {
		frm._setting_bucket_select = false;
	}, 200);
}

function load_bucket_options(frm) {
	const project = frm.doc.project || "";
	const current_bucket = frm.doc.bucket || "";
	const request_id = (frm._bucket_request_id || 0) + 1;
	frm._bucket_request_id = request_id;

	if (!project) {
		frm._bucket_name_to_id = {};
		frm._bucket_id_to_name = {};
		frm.set_df_property("bucket_select", "options", "No bucket\n+ New bucket...");
		frm.refresh_field("bucket_select");
		set_bucket_select(frm, "No bucket");
		return;
	}

	if (!frappe.model.can_read("Project Bucket")) {
		frm.set_df_property("bucket_select", "options", "No bucket");
		frm.refresh_field("bucket_select");
		set_bucket_select(frm, "No bucket");
		return;
	}

	frappe.db
		.get_list("Project Bucket", {
			filters: { project: project },
			fields: ["name", "bucket_name", "is_active", "sequence"],
			order_by: "sequence asc, bucket_name asc",
			limit: 200,
		})
		.then((list) => {
			if (frm._bucket_request_id !== request_id || (frm.doc.project || "") !== project) {
				return;
			}

			const name_to_id = {};
			const id_to_name = {};
			const options = ["No bucket"];

			(list || []).forEach((bucket) => {
				const label = bucket.bucket_name || bucket.name;
				name_to_id[label] = bucket.name;
				id_to_name[bucket.name] = label;
				if (bucket.is_active) options.push(label);
			});

			if (current_bucket && id_to_name[current_bucket] && !options.includes(id_to_name[current_bucket])) {
				options.push(id_to_name[current_bucket]);
			}
			options.push("+ New bucket...");

			frm._bucket_name_to_id = name_to_id;
			frm._bucket_id_to_name = id_to_name;
			frm.set_df_property("bucket_select", "options", options.join("\n"));
			frm.refresh_field("bucket_select");

			const selected = current_bucket ? id_to_name[current_bucket] || "No bucket" : "No bucket";
			set_bucket_select(frm, selected);
		})
		.catch(() => {
			if (frm._bucket_request_id !== request_id) return;
			frm._bucket_name_to_id = {};
			frm._bucket_id_to_name = {};
			frm.set_df_property("bucket_select", "options", "No bucket\n+ New bucket...");
			frm.refresh_field("bucket_select");
			set_bucket_select(frm, "No bucket");
		});
}

function create_new_bucket(frm) {
	const previous_label =
		(frm._bucket_id_to_name && frm._bucket_id_to_name[frm.doc.bucket]) || "No bucket";
	set_bucket_select(frm, previous_label);

	if (!frm.doc.project) {
		frappe.msgprint(__("Select a Project first, then create a bucket."));
		return;
	}

	frappe.prompt(
		[
			{
				fieldname: "bucket_name",
				label: __("Bucket Name"),
				fieldtype: "Data",
				reqd: 1,
			},
		],
		(values) => {
			const bucket_name = (values.bucket_name || "").trim();
			if (!bucket_name) return;

			frappe.db
				.insert({
					doctype: "Project Bucket",
					bucket_name: bucket_name,
					project: frm.doc.project,
					is_active: 1,
					sequence: 0,
				})
				.then((doc) => {
					return load_bucket_options(frm).then(() => {
						set_bucket_select(frm, doc.bucket_name || bucket_name);
						frm.set_value("bucket", doc.name);
					});
				})
				.catch(() => {
					frappe.show_alert({
						message: __("Could not create the bucket."),
						indicator: "red",
					});
				});
		},
		__("New Bucket"),
		__("Create")
	);
}
