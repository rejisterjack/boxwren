fn main() {
    assert_eq!(std::fs::read_to_string("/work/a").unwrap(), "hello");
    assert!(std::fs::read("/work/../outside").is_err());
    assert!(std::fs::write("/work/b", "blocked").is_err());
    assert!(std::fs::rename("/work/a", "/work/c").is_err());
}
