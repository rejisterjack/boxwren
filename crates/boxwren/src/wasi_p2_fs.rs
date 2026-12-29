//! Delegate the full synchronous filesystem interface to Wasmtime.
//! Only capture bounded path labels. Permission checks stay in the WASI host.
use super::P2State;
use crate::report::EventKind;
use wasmtime::component::{HasData, Resource};
use wasmtime_wasi::filesystem::WasiFilesystemView;
use wasmtime_wasi::p2::{
    FsError, FsResult,
    bindings::sync::{filesystem::types as fs, io::streams},
};

pub(super) struct Adapter;
impl HasData for Adapter {
    type Data<'a> = &'a mut P2State;
}

impl P2State {
    fn observe(&self, path: &str) -> Option<String> {
        self.control
            .journal
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .capture(path.as_bytes())
    }
    fn decided(&self, label: Option<String>, ok: bool) {
        if let Some(path) = label {
            super::push_event(
                &self.control.journal,
                crate::caps::event(EventKind::Filesystem, path, ok),
            );
        }
    }
}
impl fs::Host for P2State {
    fn convert_error_code(&mut self, err: FsError) -> wasmtime::Result<fs::ErrorCode> {
        fs::Host::convert_error_code(&mut self.filesystem(), err)
    }
    fn filesystem_error_code(
        &mut self,
        err: Resource<streams::Error>,
    ) -> wasmtime::Result<Option<fs::ErrorCode>> {
        fs::Host::filesystem_error_code(&mut self.filesystem(), err)
    }
}
impl fs::HostDescriptor for P2State {
    fn advise(
        &mut self,
        fd: Resource<fs::Descriptor>,
        offset: fs::Filesize,
        len: fs::Filesize,
        advice: fs::Advice,
    ) -> FsResult<()> {
        fs::HostDescriptor::advise(&mut self.filesystem(), fd, offset, len, advice)
    }
    fn sync_data(&mut self, fd: Resource<fs::Descriptor>) -> FsResult<()> {
        fs::HostDescriptor::sync_data(&mut self.filesystem(), fd)
    }
    fn get_flags(&mut self, fd: Resource<fs::Descriptor>) -> FsResult<fs::DescriptorFlags> {
        fs::HostDescriptor::get_flags(&mut self.filesystem(), fd)
    }
    fn get_type(&mut self, fd: Resource<fs::Descriptor>) -> FsResult<fs::DescriptorType> {
        fs::HostDescriptor::get_type(&mut self.filesystem(), fd)
    }
    fn set_size(&mut self, fd: Resource<fs::Descriptor>, size: fs::Filesize) -> FsResult<()> {
        fs::HostDescriptor::set_size(&mut self.filesystem(), fd, size)
    }
    fn set_times(
        &mut self,
        fd: Resource<fs::Descriptor>,
        atim: fs::NewTimestamp,
        mtim: fs::NewTimestamp,
    ) -> FsResult<()> {
        fs::HostDescriptor::set_times(&mut self.filesystem(), fd, atim, mtim)
    }
    fn read(
        &mut self,
        fd: Resource<fs::Descriptor>,
        len: fs::Filesize,
        offset: fs::Filesize,
    ) -> FsResult<(Vec<u8>, bool)> {
        fs::HostDescriptor::read(&mut self.filesystem(), fd, len, offset)
    }
    fn write(
        &mut self,
        fd: Resource<fs::Descriptor>,
        buf: Vec<u8>,
        offset: fs::Filesize,
    ) -> FsResult<fs::Filesize> {
        fs::HostDescriptor::write(&mut self.filesystem(), fd, buf, offset)
    }
    fn read_directory(
        &mut self,
        fd: Resource<fs::Descriptor>,
    ) -> FsResult<Resource<fs::DirectoryEntryStream>> {
        fs::HostDescriptor::read_directory(&mut self.filesystem(), fd)
    }
    fn sync(&mut self, fd: Resource<fs::Descriptor>) -> FsResult<()> {
        fs::HostDescriptor::sync(&mut self.filesystem(), fd)
    }
    fn create_directory_at(&mut self, fd: Resource<fs::Descriptor>, path: String) -> FsResult<()> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::create_directory_at(&mut self.filesystem(), fd, path);
        self.decided(saved_path, result.is_ok());
        result
    }
    fn stat(&mut self, fd: Resource<fs::Descriptor>) -> FsResult<fs::DescriptorStat> {
        fs::HostDescriptor::stat(&mut self.filesystem(), fd)
    }
    fn stat_at(
        &mut self,
        fd: Resource<fs::Descriptor>,
        path_flags: fs::PathFlags,
        path: String,
    ) -> FsResult<fs::DescriptorStat> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::stat_at(&mut self.filesystem(), fd, path_flags, path);
        self.decided(saved_path, result.is_ok());
        result
    }
    fn set_times_at(
        &mut self,
        fd: Resource<fs::Descriptor>,
        path_flags: fs::PathFlags,
        path: String,
        atim: fs::NewTimestamp,
        mtim: fs::NewTimestamp,
    ) -> FsResult<()> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::set_times_at(
            &mut self.filesystem(),
            fd,
            path_flags,
            path,
            atim,
            mtim,
        );
        self.decided(saved_path, result.is_ok());
        result
    }
    fn link_at(
        &mut self,
        fd: Resource<fs::Descriptor>,

        old_path_flags: fs::PathFlags,
        old_path: String,
        new_descriptor: Resource<fs::Descriptor>,
        new_path: String,
    ) -> FsResult<()> {
        let saved_old_path = self.observe(&old_path);
        let saved_new_path = self.observe(&new_path);
        let result = fs::HostDescriptor::link_at(
            &mut self.filesystem(),
            fd,
            old_path_flags,
            old_path,
            new_descriptor,
            new_path,
        );
        self.decided(saved_old_path, result.is_ok());
        self.decided(saved_new_path, result.is_ok());
        result
    }
    fn open_at(
        &mut self,
        fd: Resource<fs::Descriptor>,
        path_flags: fs::PathFlags,
        path: String,
        oflags: fs::OpenFlags,
        flags: fs::DescriptorFlags,
    ) -> FsResult<Resource<fs::Descriptor>> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::open_at(
            &mut self.filesystem(),
            fd,
            path_flags,
            path,
            oflags,
            flags,
        );
        self.decided(saved_path, result.is_ok());
        result
    }
    fn drop(&mut self, fd: Resource<fs::Descriptor>) -> wasmtime::Result<()> {
        fs::HostDescriptor::drop(&mut self.filesystem(), fd)
    }
    fn readlink_at(&mut self, fd: Resource<fs::Descriptor>, path: String) -> FsResult<String> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::readlink_at(&mut self.filesystem(), fd, path);
        self.decided(saved_path, result.is_ok());
        result
    }
    fn remove_directory_at(&mut self, fd: Resource<fs::Descriptor>, path: String) -> FsResult<()> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::remove_directory_at(&mut self.filesystem(), fd, path);
        self.decided(saved_path, result.is_ok());
        result
    }
    fn rename_at(
        &mut self,
        fd: Resource<fs::Descriptor>,
        old_path: String,
        new_fd: Resource<fs::Descriptor>,
        new_path: String,
    ) -> FsResult<()> {
        let saved_old_path = self.observe(&old_path);
        let saved_new_path = self.observe(&new_path);
        let result =
            fs::HostDescriptor::rename_at(&mut self.filesystem(), fd, old_path, new_fd, new_path);
        self.decided(saved_old_path, result.is_ok());
        self.decided(saved_new_path, result.is_ok());
        result
    }
    fn symlink_at(
        &mut self,
        fd: Resource<fs::Descriptor>,
        src_path: String,
        dest_path: String,
    ) -> FsResult<()> {
        let saved_src_path = self.observe(&src_path);
        let saved_dest_path = self.observe(&dest_path);
        let result =
            fs::HostDescriptor::symlink_at(&mut self.filesystem(), fd, src_path, dest_path);
        self.decided(saved_src_path, result.is_ok());
        self.decided(saved_dest_path, result.is_ok());
        result
    }
    fn unlink_file_at(&mut self, fd: Resource<fs::Descriptor>, path: String) -> FsResult<()> {
        let saved_path = self.observe(&path);
        let result = fs::HostDescriptor::unlink_file_at(&mut self.filesystem(), fd, path);
        self.decided(saved_path, result.is_ok());
        result
    }
    fn read_via_stream(
        &mut self,
        fd: Resource<fs::Descriptor>,
        offset: fs::Filesize,
    ) -> FsResult<Resource<streams::InputStream>> {
        fs::HostDescriptor::read_via_stream(&mut self.filesystem(), fd, offset)
    }
    fn write_via_stream(
        &mut self,
        fd: Resource<fs::Descriptor>,
        offset: fs::Filesize,
    ) -> FsResult<Resource<streams::OutputStream>> {
        fs::HostDescriptor::write_via_stream(&mut self.filesystem(), fd, offset)
    }
    fn append_via_stream(
        &mut self,
        fd: Resource<fs::Descriptor>,
    ) -> FsResult<Resource<streams::OutputStream>> {
        fs::HostDescriptor::append_via_stream(&mut self.filesystem(), fd)
    }
    fn is_same_object(
        &mut self,
        a: Resource<fs::Descriptor>,
        b: Resource<fs::Descriptor>,
    ) -> wasmtime::Result<bool> {
        fs::HostDescriptor::is_same_object(&mut self.filesystem(), a, b)
    }
    fn metadata_hash(&mut self, fd: Resource<fs::Descriptor>) -> FsResult<fs::MetadataHashValue> {
        fs::HostDescriptor::metadata_hash(&mut self.filesystem(), fd)
    }
    fn metadata_hash_at(
        &mut self,
        fd: Resource<fs::Descriptor>,
        path_flags: fs::PathFlags,
        path: String,
    ) -> FsResult<fs::MetadataHashValue> {
        let saved_path = self.observe(&path);
        let result =
            fs::HostDescriptor::metadata_hash_at(&mut self.filesystem(), fd, path_flags, path);
        self.decided(saved_path, result.is_ok());
        result
    }
}
impl fs::HostDirectoryEntryStream for P2State {
    fn read_directory_entry(
        &mut self,
        stream: Resource<fs::DirectoryEntryStream>,
    ) -> FsResult<Option<fs::DirectoryEntry>> {
        fs::HostDirectoryEntryStream::read_directory_entry(&mut self.filesystem(), stream)
    }
    fn drop(&mut self, stream: Resource<fs::DirectoryEntryStream>) -> wasmtime::Result<()> {
        fs::HostDirectoryEntryStream::drop(&mut self.filesystem(), stream)
    }
}
