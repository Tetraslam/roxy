pub mod arxiv;
pub mod config;
pub mod lab;
pub mod model;
pub mod store;
pub mod typst_render;
pub mod workspace;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::MasteryStatus;

    #[test]
    fn parses_folds_and_scans_workspace() {
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path();
        std::fs::create_dir_all(ws.join("lib")).unwrap();
        std::fs::write(ws.join("lib/roxy.typ"), workspace::DEFAULT_ROXY_TYP).unwrap();
        std::fs::create_dir_all(ws.join("units/math/unit-a/widgets")).unwrap();
        std::fs::write(
            ws.join("units/math/unit-a/unit.toml"),
            "title = \"Dual Spaces\"\ntrack = \"math\"\nstatus = \"reading\"\ntags = [\"linear-algebra\"]\n",
        )
        .unwrap();
        std::fs::write(
            ws.join("units/math/unit-a/notes.typ"),
            "#import \"/lib/roxy.typ\": *\n#roxy-doc(title: \"Dual Spaces\")[\n  #hint(1, title: \"Try dual basis\")[Use $e_i^*(e_j) = delta_{ij}$.]\n  #derivation(2, title: \"Full proof\")[QED]\n]\n",
        )
        .unwrap();
        std::fs::write(
            ws.join("units/math/unit-a/widgets/demo.json"),
            r#"{"title": "Eigen Explorer", "kind": "plot", "params": []}"#,
        )
        .unwrap();

        let store = store::Store::open(&ws.join("index.db")).unwrap();
        let (graph, pairs) = workspace::scan_workspace(ws, Some(&store)).unwrap();
        assert_eq!(graph.units.len(), 1);
        assert_eq!(graph.units[0].widget_count, 1);

        store.reindex_units(&pairs).unwrap();
        let hits = store.search_unit_ids("dual").unwrap();
        assert_eq!(hits, vec!["math/unit-a"]);

        let detail = workspace::load_unit_detail(ws, "math/unit-a", Some(&store)).unwrap();
        assert_eq!(detail.folds.len(), 2);
        assert_eq!(detail.folds[0].label, "Try dual basis");

        workspace::update_unit_status(ws, "math/unit-a", MasteryStatus::Proven).unwrap();
        let detail2 = workspace::load_unit_detail(ws, "math/unit-a", Some(&store)).unwrap();
        assert_eq!(detail2.summary.status, MasteryStatus::Proven);
    }

    #[tokio::test]
    async fn compiles_typst_and_runs_python_lab() {
        let tmp = tempfile::tempdir().unwrap();
        let ws = tmp.path();
        std::fs::create_dir_all(ws.join("lib")).unwrap();
        std::fs::write(ws.join("lib/roxy.typ"), workspace::DEFAULT_ROXY_TYP).unwrap();
        std::fs::create_dir_all(ws.join("units/demo/hello")).unwrap();
        std::fs::write(
            ws.join("units/demo/hello/unit.toml"),
            "title = \"Hello\"\ntrack = \"demo\"\n",
        )
        .unwrap();
        std::fs::write(
            ws.join("units/demo/hello/notes.typ"),
            "#import \"/lib/roxy.typ\": *\n#roxy-doc(title: \"Hello\")[\n  $ A v = lambda v $\n  #hint(1, title: \"First nudge\")[Check determinant.]\n]\n",
        )
        .unwrap();
        std::fs::write(
            ws.join("units/demo/hello/lab.py"),
            "import json\nprint('hello roxy')\nprint('ROXY_CHECK::' + json.dumps({'name': 'trace matches sum', 'passed': True, 'detail': 'err=0.0'}))\nprint('ROXY_DATA::' + json.dumps({'answer': 42}))\n",
        )
        .unwrap();

        let render = typst_render::compile_unit_typst(
            ws,
            &ws.join("cache"),
            "typst",
            "demo/hello",
            "light",
            &[1],
        )
        .await
        .unwrap();
        assert!(render.ok, "typst render error: {:?}", render.error);
        assert_eq!(render.pages.len(), 1);
        assert!(render.pages[0].contains("<svg"));

        let run = lab::run_unit_lab(ws, "uv", "demo/hello").await.unwrap();
        assert!(run.ok, "lab failed: {}", run.stderr);
        assert_eq!(run.checks.len(), 1);
        assert!(run.checks[0].passed);
        assert_eq!(run.data.get("answer").and_then(|v| v.as_i64()), Some(42));
    }
}
